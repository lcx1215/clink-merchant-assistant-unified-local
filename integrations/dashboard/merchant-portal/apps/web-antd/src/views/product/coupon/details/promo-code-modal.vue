<script setup lang="ts">
import type { CurrencyInput } from '../../components/model';
import type { CurrencyAndAmount } from '../model';

import type { CustomerInfo } from '#/api/customer/model';

import { ref, shallowRef, useTemplateRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { cloneDeep, uniqueId } from 'lodash-es';

import { generatePromoCode } from '#/api/product/promo-code';

import { transformPromoCodeFormData } from '../common';
import { CodesForm } from '../components';

const emit = defineEmits<{ reload: [] }>();

const priceList = shallowRef<CurrencyInput[]>([]);
const isFixedAmountMode = ref(true);
const codesFormRef = useTemplateRef('codesFormRef');

const currentCouponId = shallowRef('');
const customersData = ref<CustomerInfo[]>([]);

const [Modal, modalApi] = useVbenModal({
  title: $t('product.promoCode.add'),
  fullscreenButton: false,
  destroyOnClose: true,
  closeOnClickModal: false,
  onConfirm: handleSubmit,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { couponId, customers, currencyAmountList } = modalApi.getData() as {
      couponId: string;
      currencyAmountList: CurrencyAndAmount[];
      customers: CustomerInfo[];
    };
    currentCouponId.value = couponId;
    customersData.value = customers;

    if (currencyAmountList.length === 0) {
      isFixedAmountMode.value = false;
    } else {
      priceList.value = currencyAmountList.map((item) => ({
        _id: uniqueId(),
        currency: item.currency,
      }));
      isFixedAmountMode.value = true;
    }

    modalApi.modalLoading(false);
  },
  async onOpened() {
    // 添加一条数据
    if (!codesFormRef.value) {
      console.warn('codesFormRef is null');
      return;
    }
    await codesFormRef.value.handleAdd();
  },
});

async function handleSubmit() {
  try {
    modalApi.lock(true);
    if (!codesFormRef.value) {
      console.warn('codesFormRef is null');
      return;
    }
    const formData = await codesFormRef.value.validate();
    console.log(formData);
    if (formData.length !== 1) {
      console.warn('formData length !== 1');
      return;
    }
    const data = cloneDeep(formData[0]);
    console.log(data);

    const requestData = transformPromoCodeFormData(data);
    await generatePromoCode(currentCouponId.value, requestData);
    emit('reload');
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}
</script>

<template>
  <Modal>
    <CodesForm
      ref="codesFormRef"
      :customer-list="customersData"
      :price-list="priceList"
      :single-input="!isFixedAmountMode"
      :hide-add-button="true"
      :hide-delete-button="true"
      :hide-currency-add-button="isFixedAmountMode"
      :hide-currency-delete-button="isFixedAmountMode"
      :hide-limit-tip="true"
    />
  </Modal>
</template>
