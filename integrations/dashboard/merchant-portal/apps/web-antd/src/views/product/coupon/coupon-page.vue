<script setup lang="ts">
import type { RadioChangeEvent } from 'ant-design-vue';
import type { FormInstance } from 'ant-design-vue/es/form';

import type { CouponFormModelValue, PriceDTO } from './model';

import type { CouponCreateRequest } from '#/api/product/coupon/model';

import { computed, nextTick, ref, useTemplateRef } from 'vue';

import { DictEnum } from '@vben/constants';
import { useTabs } from '@vben/hooks';
import { cn } from '@vben/utils';

import {
  Checkbox,
  DatePicker,
  Form,
  FormItem,
  Input,
  message,
  RadioGroup,
  Spin,
  Switch,
} from 'ant-design-vue';
import dayjs from 'dayjs';
import { cloneDeep, uniqueId } from 'lodash-es';

import { newCoupon } from '#/api/product/coupon';
import {
  ApplyType,
  DiscountType,
  DurationType,
} from '#/api/product/coupon/enums';
import { $t } from '#/locales';
import { router } from '#/router';
import { getDictOptions } from '#/utils/dict';

import {
  dateTimeRule,
  disabledDate,
  transformPromoCodeFormData,
} from './common';
import { CodesForm, CouponPriceDynamicForm } from './components';
import { couponEvent } from './event';
import { useCustomerList, useProductAndProductSelect } from './hooks';
import ProductSelect from './product-select.vue';

const isUpdate = ref(false);

/**
 * 定义默认值 用于reset
 */
const defaultValues: CouponFormModelValue = {
  name: '',
  id: undefined,
  type: 'PERCENTAGE',
  percentage: undefined,
  fixedAmountList: [],
  applyToProductOrPrice: 'NONE',
  applyIdListForProduct: [],
  applyIdListForPrice: [],
  durationType: 'ONCE',
  durationForMonth: '1',
  limitDateEnable: false,
  limitDate: dayjs().format('YYYY-MM-DD 23:59:59'),
  limitCountEnable: false,
  limitCount: '1',
  codeEnable: false,
};

/**
 * 表单数据ref
 */
const formData = ref(defaultValues);

const formLoading = ref(false);
const formInstance = ref<FormInstance>();
// 最后的优惠券code表单
const codesFormRef = useTemplateRef('codesFormRef');
// 动态价格表单
const priceDynamicsFormRef = useTemplateRef('priceDynamicsForm');

async function handleConfirm() {
  if (!formInstance.value) {
    return;
  }
  // 开始loading
  formLoading.value = true;
  try {
    // 校验主表单
    await formInstance.value.validate();

    // 固定金额 校验
    if (formData.value.type === 'FIXED_AMOUNT') {
      await priceDynamicsFormRef.value?.validatePrice();
    }
    // 产品/价格已经自带了原生长度校验 跳过

    // 优惠券code 校验
    if (formData.value.codeEnable) {
      await codesFormRef.value?.validate();
    }
    // 可能会做数据处理 使用cloneDeep深拷贝
    const data = cloneDeep(formData.value);

    const requestData: Partial<CouponCreateRequest> = {
      couponName: data.name,
      discountType: data.type as DiscountType,
      applyType: data.applyToProductOrPrice as ApplyType,
      durationType: data.durationType as DurationType,
    };
    // 自定义ID
    if (data.id?.trim()) {
      requestData.couponId = data.id;
    }

    // 百分比折扣
    if (data.type === DiscountType.PERCENTAGE) {
      requestData.percentage = Number(data.percentage);
    }
    // 固定金额
    if (data.type === DiscountType.FIXED_AMOUNT) {
      const price = await priceDynamicsFormRef.value?.validatePrice();
      const obj: Record<string, any> = {};
      (price ?? []).forEach((item) => {
        obj[item.currency ?? ''] = item.unitAmount;
      });
      requestData.fixedAmounts = obj;
    }

    // 适用于产品
    if (data.applyToProductOrPrice === ApplyType.PRODUCT) {
      requestData.applicableProducts = data.applyIdListForProduct;
    }
    // 适用于价格
    if (data.applyToProductOrPrice === ApplyType.PRICE) {
      const submitData = priceSelectRef.value?.getSubmitData() as PriceDTO;
      requestData.applicablePrices = submitData;
    }

    // 持续时间 月份传入
    if (data.durationType === DurationType.REPEATING) {
      requestData.durationMonths = data.durationForMonth as unknown as number;
    }

    // 最大赎回次数
    if (data.limitCountEnable) {
      requestData.maxRedemptionCount = data.limitCount as unknown as number;
    }

    // 日期 目前只需要支持end
    if (data.limitDateEnable) {
      requestData.validPeriodEnd = dayjs(data.limitDate).valueOf();
    }
    // 创建 促销码
    if (data.codeEnable) {
      const codeFormDataList = await codesFormRef.value?.validate();
      if (codeFormDataList && codeFormDataList.length > 0) {
        const codeReqDataList = codeFormDataList?.map((item) =>
          transformPromoCodeFormData(item),
        );
        requestData.promotionCodes = codeReqDataList;
      }
    }

    await newCoupon(requestData as CouponCreateRequest);
    await closeCurrentTab();
    await router.replace({ path: '/products', state: { tab: 'coupon' } });
    await nextTick();
    couponEvent.emit('query');
  } finally {
    formLoading.value = false;
  }
}

// 百分比 单输入框
const singleInput = computed(() => {
  return formData.value.type === 'PERCENTAGE';
});
function handleTypeChange(e: RadioChangeEvent) {
  const type = e.target.value;
  // 固定金额
  if (type === 'FIXED_AMOUNT') {
    formData.value.fixedAmountList = [
      {
        _id: uniqueId(),
        currency: 'USD',
        unitAmount: undefined,
      },
    ];
  }
}

const applyTypeDisabled = ref(false);
async function handleCodeFormBeforeAdd() {
  if (formData.value.type !== 'FIXED_AMOUNT') {
    applyTypeDisabled.value = true;
    return;
  }
  try {
    // 固定金额 需要校验
    await priceDynamicsFormRef.value?.validatePrice();
    applyTypeDisabled.value = true;
  } catch {
    message.warning($t('product.coupon.codes.amountFirstRequired'));
    throw new Error('must validate');
  }
}
const hideCodeFormMinAmountAdd = computed(() => {
  return formData.value.type === 'FIXED_AMOUNT';
});

function handleCodeRemoveAll() {
  applyTypeDisabled.value = false;
}

function handleCodeEnableChange(checked: any) {
  console.log(checked);
  if (checked) {
    return;
  }
  // 清空所有已经创建的优惠码
  codesFormRef.value?.removeAll();
  // 取消禁用
  handleCodeRemoveAll();
}

const productSelectRef = ref<InstanceType<typeof ProductSelect>>();
const priceSelectRef = ref<InstanceType<typeof ProductSelect>>();

const { productListRef } = useProductAndProductSelect();

const applyTypeOptions = getDictOptions(DictEnum.coupon_apply_type);
const discountTypeOptions = getDictOptions(DictEnum.coupon_discount_type);
const durationTypeOptions = getDictOptions(DictEnum.coupon_duration_type);

const { customers } = useCustomerList();
const { closeCurrentTab } = useTabs();
async function handleBack() {
  await closeCurrentTab();
  await router.push({ path: '/products', state: { tab: 'coupon' } });
  await nextTick();
  couponEvent.emit('query');
}
</script>

<template>
  <div
    class="container max-w-[700px] bg-white"
    :class="cn('rounded-[6px] border', 'my-6 py-5')"
  >
    <Spin :spinning="formLoading">
      <div :class="cn('flex flex-col')">
        <span class="text-[28px] font-bold text-[#1a1b25]">
          {{ $t('product.coupon.add') }}
        </span>
        <span class="text-[14px] text-[#414552]">
          {{ $t('product.coupon.addTip') }}
        </span>
      </div>

      <Form ref="formInstance" class="mt-4" layout="vertical" :model="formData">
        <FormItem
          :label="$t('product.coupon.name')"
          name="name"
          :rules="[{ required: true }]"
        >
          <template #extra>
            {{ $t('product.coupon.nameTip') }}
          </template>
          <Input
            :placeholder="$t('ui.formRules.required')"
            v-model:value="formData.name"
            allow-clear
            :show-count="true"
            :maxlength="40"
          />
        </FormItem>

        <!-- <FormItem :label="$t('product.coupon.id')" name="id">
          <template #extra>
            {{ $t('product.coupon.idTip') }}
          </template>
          <Input
            :placeholder="$t('ui.formRules.required')"
            v-model:value="formData.id"
            allow-clear
          />
        </FormItem> -->

        <FormItem
          :label="$t('product.coupon.type')"
          name="type"
          :rules="[{ required: true }]"
        >
          <Spin :spinning="discountTypeOptions.length === 0">
            <RadioGroup
              :disabled="applyTypeDisabled"
              v-model:value="formData.type"
              :options="discountTypeOptions"
              option-type="button"
              button-style="solid"
              @change="handleTypeChange"
            />
          </Spin>
        </FormItem>

        <!-- 固定百分比 -->
        <FormItem
          v-if="formData.type === 'PERCENTAGE'"
          :label="$t('product.coupon.percent')"
          :rules="[
            {
              required: true,
              message: $t('product.coupon.percentRequired'),
              pattern: /^(100|[1-9][0-9]?)$/,
            },
          ]"
          name="percentage"
        >
          <Input
            v-model:value="formData.percentage"
            :placeholder="$t('ui.formRules.required')"
            allow-clear
          >
            <template #addonAfter>%</template>
          </Input>
        </FormItem>

        <!-- 按币种 手动校验 -->
        <FormItem
          v-if="formData.type === 'FIXED_AMOUNT'"
          :label="$t('product.coupon.discountAmount')"
        >
          <CouponPriceDynamicForm
            v-model:value="formData.fixedAmountList"
            ref="priceDynamicsForm"
            :disabled-input="applyTypeDisabled"
            :disabled-currency="applyTypeDisabled"
            :hide-add="applyTypeDisabled"
            :hide-delete="applyTypeDisabled"
          />
        </FormItem>

        <FormItem
          :label="$t('product.coupon.applyType')"
          name="applyToProductOrPrice"
          :rules="[{ required: true }]"
        >
          <Spin :spinning="applyTypeOptions.length === 0">
            <RadioGroup
              v-model:value="formData.applyToProductOrPrice"
              :options="applyTypeOptions"
              option-type="button"
              button-style="solid"
            />
          </Spin>
        </FormItem>

        <FormItem
          v-if="formData.applyToProductOrPrice === 'PRODUCT'"
          name="applyIdListForProduct"
          :rules="[
            { required: true, message: $t('product.coupon.chooseOneRequired') },
          ]"
        >
          <ProductSelect
            ref="productSelectRef"
            v-model:current="formData.applyIdListForProduct"
            :product-list="productListRef"
            type="product"
            :readonly="isUpdate"
            :hide-select="isUpdate"
          />
        </FormItem>

        <FormItem
          v-if="formData.applyToProductOrPrice === 'PRICE'"
          name="applyIdListForPrice"
          :rules="[
            { required: true, message: $t('product.coupon.chooseOneRequired') },
          ]"
        >
          <ProductSelect
            ref="priceSelectRef"
            v-model:current="formData.applyIdListForPrice"
            :product-list="productListRef"
            type="price"
            :readonly="isUpdate"
            :hide-select="isUpdate"
          />
        </FormItem>

        <FormItem
          :label="$t('product.coupon.duration')"
          name="durationType"
          :rules="[{ required: true }]"
        >
          <template #extra>
            {{ $t('product.coupon.durationTip') }}
            <a class="font-semibold" href="#">
              {{ $t('product.coupon.durationLearnMore') }}
            </a>
          </template>

          <Spin :spinning="durationTypeOptions.length === 0">
            <RadioGroup
              v-model:value="formData.durationType"
              :options="durationTypeOptions"
              option-type="button"
              button-style="solid"
            />
          </Spin>

          <FormItem
            class="mt-4"
            :label="$t('product.coupon.monthCount')"
            v-if="formData.durationType === 'REPEATING'"
            name="durationForMonth"
            :rules="[
              {
                required: true,
                message: $t('product.coupon.greaterThan1'),
                pattern: /^[1-9]\d*$/,
              },
            ]"
          >
            <Input
              v-model:value="formData.durationForMonth"
              :addon-after="$t('product.coupon.month')"
              :placeholder="$t('ui.formRules.required')"
            />
          </FormItem>
        </FormItem>

        <FormItem :label="$t('product.coupon.redemptionLimits')">
          <div class="flex flex-col gap-4">
            <Checkbox class="w-fit" v-model:checked="formData.limitDateEnable">
              {{ $t('product.coupon.redemptionLimitsDate') }}
            </Checkbox>
            <FormItem
              v-if="formData.limitDateEnable"
              :rules="[
                { required: true, message: $t('product.coupon.dateRequired') },
                dateTimeRule,
              ]"
              name="limitDate"
            >
              <DatePicker
                v-model:value="formData.limitDate"
                :show-time="true"
                value-format="YYYY-MM-DD HH:mm:ss"
                format="YYYY-MM-DD HH:mm:ss"
                :disabled-date="disabledDate"
                allow-clear
              />
            </FormItem>

            <Checkbox class="w-fit" v-model:checked="formData.limitCountEnable">
              {{ $t('product.coupon.redemptionLimitsTimes') }}
            </Checkbox>
            <FormItem
              v-if="formData.limitCountEnable"
              :rules="[
                {
                  required: true,
                  message: $t('product.coupon.greaterThan1'),
                  pattern: /^[1-9]\d*$/,
                },
              ]"
              name="limitCount"
            >
              <template #extra>
                {{ $t('product.coupon.countTip') }}
              </template>
              <Input
                class="w-[300px]"
                v-model:value="formData.limitCount"
                :addon-after="$t('product.coupon.times')"
                :placeholder="$t('ui.formRules.required')"
              />
            </FormItem>
          </div>
        </FormItem>

        <FormItem>
          <div class="flex items-center gap-2">
            <Switch
              v-model:checked="formData.codeEnable"
              @change="handleCodeEnableChange"
            />
            {{ $t('product.coupon.codeEnable') }}
          </div>
        </FormItem>

        <CodesForm
          ref="codesFormRef"
          class="mb-4"
          :customer-list="customers"
          v-show="formData.codeEnable"
          :price-list="formData.fixedAmountList"
          :single-input="singleInput"
          :before-add="handleCodeFormBeforeAdd"
          @remove-all="handleCodeRemoveAll"
          :hide-currency-add-button="hideCodeFormMinAmountAdd"
          :hide-currency-delete-button="hideCodeFormMinAmountAdd"
        />
      </Form>

      <div class="flex items-center justify-end gap-4">
        <a-button @click="handleBack">
          {{ $t('product.coupon.cancel') }}
        </a-button>

        <a-button type="primary" @click="handleConfirm">
          {{ $t('pages.common.add') }}
        </a-button>
      </div>
    </Spin>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-checkbox-group) {
  flex-direction: column;
  gap: 8px;
}

// 解决Currency discount高度重叠
:deep(.ant-form-horizontal .ant-form-item-control) {
  flex: 0 !important;
}

:deep(.ant-form-item-extra) {
  margin-top: 8px;
}
</style>
