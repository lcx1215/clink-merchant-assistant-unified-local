<script setup lang="ts">
import type { PriceVoList, ProductFormData } from '#/api/product/model';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { cloneDeep } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { productAdd, productInfo, productUpdate } from '#/api/product';
import { useBeforeCloseDiff } from '#/utils/popup';

import { drawerSchema } from '../data';
import I18nNameInput from './i18n-name-input.vue';
import PriceInput from './price-input.vue';

const emit = defineEmits<{ reload: [] }>();
const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('product.edit') : $t('product.add');
});

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    labelWidth: 120,
  },
  schema: drawerSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
});

async function customGetter() {
  const v = await formApi.getValues();
  // update状态 不需要对比priceBoList字段
  if (isUpdate.value) {
    Reflect.deleteProperty(v, 'priceBoList');
  }
  return JSON.stringify(v);
}

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: customGetter,
    currentGetter: customGetter,
  },
);

const [BasicDrawer, drawerApi] = useVbenDrawer({
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { productId } = drawerApi.getData() as { productId?: string };
    isUpdate.value = !!productId;
    if (isUpdate.value && productId) {
      const record = await productInfo(productId);
      await Promise.all([
        formApi.setValues(record),
        // 字段不一致 需要单独set
        formApi.setFieldValue('priceBoList', record.priceVoList),
      ]);
    }
    await markInitialized();
    drawerApi.drawerLoading(false);
  },
});

async function handleClosed() {
  await formApi.resetForm();
  resetInitialized();
  // 直接修改价格 也需要刷新 放在close逻辑中  即关闭窗口都需要刷新table
  emit('reload');
}

async function handleConfirm() {
  try {
    drawerApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues()) as ProductFormData;
    // 添加时需要设置默认价格
    if (data.priceBoList && data.priceBoList.length > 0 && !isUpdate.value) {
      // 是否已经设置了默认价格
      const hasDefaultPrice = data.priceBoList.some(
        (item) => item.isDefaultPrice,
      );
      // 如果没有设置默认价格 则设置第一个为默认价格
      if (!hasDefaultPrice) {
        data.priceBoList[0]!.isDefaultPrice = true;
      }
    }
    if (isUpdate.value) {
      // update不需要这个参数
      data.priceBoList = void 0;
      await productUpdate(data);
    } else {
      /**
       * add需要过滤price的id(本地uniqueId) 后端已经做了限制(更保险起见)
       * productId也需要删除
       */
      data.priceBoList?.forEach((item) => {
        Reflect.deleteProperty(item, 'priceId');
        Reflect.deleteProperty(item, 'productId');
      });
      // 不需要defaultPrice
      Reflect.deleteProperty(data, 'defaultPrice');
      await productAdd(data);
    }
    resetInitialized();
    // emit('reload');
    drawerApi.close();
    await formApi.resetForm();
  } catch (error) {
    console.error(error);
  } finally {
    drawerApi.lock(false);
  }
}

function handleUpdateI18nNames(value: Record<string, string>) {
  formApi.setFieldValue('localizedNames', value);
}

function handleUpdateValue(value: PriceVoList[]) {
  formApi.setFieldValue('priceBoList', value);
}

function handleUpdateDefaultPrice(defaultPriceId: string) {
  formApi.setFieldValue('defaultPrice', defaultPriceId);
}
</script>

<template>
  <BasicDrawer :title="title" class="w-[600px]">
    <BasicForm>
      <template #localizedNames>
        <I18nNameInput
          :value="formApi.form.values.localizedNames"
          @update:value="handleUpdateI18nNames"
        />
      </template>
      <template #priceBoList>
        <PriceInput
          :default-price="formApi.form.values.defaultPrice"
          :product-id="formApi.form.values.productId"
          :value="formApi.form.values.priceBoList"
          @update:default-price="handleUpdateDefaultPrice"
          @update:value="handleUpdateValue"
        />
      </template>
    </BasicForm>
  </BasicDrawer>
</template>
