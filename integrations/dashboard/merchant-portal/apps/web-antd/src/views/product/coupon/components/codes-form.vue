<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';
import type { CheckboxChangeEvent } from 'ant-design-vue/es/checkbox/interface';

import type { CurrencyInput } from '../../components/model';
import type { CodesFormFields, CodesFormFieldsWithAmount } from '../model';

import type { CustomerInfo } from '#/api/customer/model';

import { ref, useTemplateRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { cloneDeep, cn } from '@vben/utils';

import { QuestionCircleOutlined, UpOutlined } from '@ant-design/icons-vue';
import {
  Checkbox,
  DatePicker,
  Empty,
  Form,
  FormItem,
  Input,
  Select,
  Tooltip,
} from 'ant-design-vue';
import dayjs from 'dayjs';
import { uniqueId } from 'lodash-es';

import { CouponPriceDynamicForm } from '.';
import { dateTimeRule, disabledDate } from '../common';
import countInputModal from './count-input-modal.vue';

const props = defineProps<{
  /**
   * 新增前校验
   */
  beforeAdd?: () => Promise<void>;
  customerList: CustomerInfo[];
  /**
   * 隐藏新增按钮
   */
  hideAddButton?: boolean;
  /**
   * 隐藏币种新增按钮
   */
  hideCurrencyAddButton?: boolean;
  /**
   * 隐藏币种删除按钮
   */
  hideCurrencyDeleteButton?: boolean;
  hideDeleteButton?: boolean;
  /**
   * 不显示最顶部的提示
   */
  hideLimitTip?: boolean;
  /**
   * 外部绑定的price信息 需要根据来对应
   */
  priceList: CurrencyInput[];
  /**
   * 最后的金额限制输入
   * 单条 + 不允许新增
   */
  singleInput?: boolean;
}>();

const emit = defineEmits<{ removeAll: [] }>();

/**
 * 最多允许添加20条
 */
const MAX_LIMIT = 20;

const couponPriceDynamicsForm = useTemplateRef('couponPriceDynamicsForm');

function handleMinAmountChange(e: CheckboxChangeEvent) {
  const checked = e.target.checked;
  // 没选中 不做处理
  if (!checked) {
    return;
  }
  // 根据type处理
  if (props.singleInput) {
    modelList.value.forEach((item) => {
      // 已经添加的不做处理 防止第二个勾选 第一个的数据被删除
      if (item.minAmountList && item.minAmountList.length > 0) {
        return;
      }
      item.minAmountList = [
        {
          _id: uniqueId(),
          currency: 'USD',
          unitAmount: undefined,
        },
      ];
    });
  } else {
    // 多条 转换
    modelList.value.forEach((item) => {
      // 已经添加的不做处理 防止第二个勾选 第一个的数据被删除
      if (item.minAmountList && item.minAmountList.length > 0) {
        return;
      }
      item.minAmountList = props.priceList.map((c) => ({
        ...c,
        unitAmount: undefined,
      }));
    });
  }
}

const modelList = ref<CodesFormFields[]>([]);

async function handleBeforeOpenAddModal() {
  if (props.beforeAdd) {
    await props.beforeAdd();
  }
  modalApi.setData({ count: modelList.value.length }).open();
}

async function handleAdd(size?: number) {
  for (let i = 0; i < (size || 1); i++) {
    modelList.value.push({
      _id: uniqueId(),
      customerIds: [],
      validDate: dayjs().format('YYYY-MM-DD 23:59:59'),
    });
  }
}

function handleDelete(_id: string) {
  modelList.value = modelList.value.filter((item) => item._id !== _id);
  if (modelList.value.length === 0) {
    emit('removeAll');
  }
}

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

const formInstanceList = ref<FormInstance[]>([]);
async function validate() {
  if (!formInstanceList.value || formInstanceList.value.length === 0) {
    return [];
  }
  if (
    !couponPriceDynamicsForm.value ||
    couponPriceDynamicsForm.value.length === 0
  ) {
    return [];
  }

  if (formInstanceList.value.length !== couponPriceDynamicsForm.value.length) {
    console.warn('表单数量不一致');
    return [];
  }
  const list: CodesFormFieldsWithAmount[] = [];
  // 校验动态表单
  for (let i = 0; i < formInstanceList.value.length; i++) {
    // 主表单
    await formInstanceList.value[i]!.validate();

    let childFormData: CurrencyInput[] = [];
    // 只校验在勾选情况下
    if (modelList.value[i]?.minAmountEnable) {
      // 金额表单
      childFormData = await couponPriceDynamicsForm.value[i]!.validatePrice();
    }
    const validFormData = cloneDeep(modelList.value[i]);

    list.push({
      ...validFormData,
      amountList: childFormData,
      _id: uniqueId(),
    });
  }

  return list;
}

function removeAll() {
  modelList.value = [];
}

defineExpose({
  validate,
  handleAdd,
  removeAll,
});
const [Modal, modalApi] = useVbenModal({
  connectedComponent: countInputModal,
});
</script>

<template>
  <div>
    <div v-if="!hideLimitTip" class="mb-2 ml-1 text-sm text-gray-500">
      {{
        $t('product.coupon.codes.createdCount', {
          count: modelList.length,
          limit: MAX_LIMIT,
        })
      }}
      <Tooltip
        placement="top"
        :title="$t('product.coupon.codes.createdCountTip')"
      >
        <QuestionCircleOutlined class="ml-1" />
      </Tooltip>
    </div>

    <!-- <a-button @click="validate">测试校验</a-button> -->
    <div
      class="mb-4 rounded-[6px] border px-4 py-2"
      v-for="(item, index) in modelList"
      :key="item._id"
      :class="cn('flex flex-col')"
    >
      <div :class="cn('mb-2 flex items-center justify-between')">
        <span class="text-[#687385]">
          {{ item.code || $t('product.coupon.codes.createTip') }}
        </span>
        <div :class="cn('flex items-center gap-2')">
          <a-button
            v-if="!hideDeleteButton"
            type="link"
            danger
            @click="handleDelete(item._id)"
          >
            {{ $t('pages.common.delete') }}
          </a-button>

          <UpOutlined
            :class="
              cn(
                'cursor-pointer',
                {
                  'rotate-180': item.fold,
                },
                'transition-transform duration-300',
              )
            "
            @click="item.fold = !item.fold"
          />
        </div>
      </div>

      <Form
        ref="formInstanceList"
        :class="
          cn({
            'max-h-[9999px]': !item.fold,
            'max-h-0 overflow-hidden': item.fold,
          })
        "
        :model="modelList"
        layout="vertical"
      >
        <div class="flex flex-col gap-2">
          <FormItem
            :label="$t('product.coupon.codes.name')"
            :name="[index, 'code']"
            :rules="[
              {
                // required: false,
                pattern: /^[a-zA-Z0-9]+$/,
                message: $t('product.coupon.codes.nameRequired'),
              },
            ]"
          >
            <Input
              :placeholder="$t('ui.formRules.required')"
              v-model:value="item.code"
              allow-clear
              :show-count="true"
              :maxlength="32"
            />
          </FormItem>

          <Checkbox v-model:checked="item.firstTimeEnable">
            {{ $t('product.coupon.codes.firstOrder') }}
          </Checkbox>

          <Checkbox v-model:checked="item.customerEnable">
            {{ $t('product.coupon.codes.customer') }}
          </Checkbox>
          <FormItem v-if="item.customerEnable">
            <Select
              v-model:value="item.customerIds"
              :placeholder="$t('ui.formRules.selectRequired')"
              allow-clear
              :options="customerList"
              :field-names="{ label: 'customerName', value: 'customerId' }"
              mode="multiple"
              show-search
              option-filter-prop="label"
            />
          </FormItem>

          <!-- <Checkbox v-model:checked="item.limitCustomerTimesEnable">
            {{ $t('product.coupon.codes.customerLimit') }}
          </Checkbox> -->
          <FormItem
            v-if="item.limitCustomerTimesEnable"
            :name="[index, 'limitCustomerTimes']"
            :rules="[
              {
                required: true,
                pattern: /^[1-9]\d*$/,
                message: $t('product.coupon.greaterThan1'),
              },
            ]"
          >
            <Input
              v-model:value="item.limitCustomerTimes"
              allow-clear
              :placeholder="$t('ui.formRules.required')"
              :addon-after="$t('product.coupon.times')"
            />
          </FormItem>

          <Checkbox v-model:checked="item.limitTimesEnable">
            {{ $t('product.coupon.codes.countLimit') }}
          </Checkbox>
          <FormItem
            v-if="item.limitTimesEnable"
            :name="[index, 'limitTimes']"
            :rules="[
              {
                required: true,
                pattern: /^[1-9]\d*$/,
                message: $t('product.coupon.greaterThan1'),
              },
            ]"
          >
            <Input
              v-model:value="item.limitTimes"
              allow-clear
              :placeholder="$t('ui.formRules.required')"
              :addon-after="$t('product.coupon.times')"
            />
          </FormItem>

          <Checkbox v-model:checked="item.validDateEnable">
            {{ $t('product.coupon.codes.date') }}
          </Checkbox>
          <FormItem
            v-if="item.validDateEnable"
            :name="[index, 'validDate']"
            :rules="[
              { required: true, message: $t('product.coupon.dateRequired') },
              dateTimeRule,
            ]"
          >
            <DatePicker
              v-model:value="item.validDate"
              allow-clear
              :show-time="true"
              format="YYYY-MM-DD HH:mm:ss"
              value-format="YYYY-MM-DD HH:mm:ss"
              :disabled-date="disabledDate"
            />
          </FormItem>

          <Checkbox
            v-model:checked="item.minAmountEnable"
            @change="handleMinAmountChange"
          >
            {{ $t('product.coupon.codes.minAmount') }}
          </Checkbox>
          <FormItem v-show="item.minAmountEnable">
            <CouponPriceDynamicForm
              v-model:value="item.minAmountList"
              ref="couponPriceDynamicsForm"
              :hide-add="hideCurrencyAddButton"
              :hide-delete="hideCurrencyDeleteButton"
              :disabled-currency="!singleInput"
            />
          </FormItem>
        </div>
      </Form>
    </div>

    <Empty v-if="modelList.length === 0" :image="simpleImage" />

    <a-button
      v-if="!hideAddButton && modelList.length < MAX_LIMIT"
      block
      type="dashed"
      @click="handleBeforeOpenAddModal"
    >
      {{ $t('pages.common.add') }}
    </a-button>

    <Modal @confirm="handleAdd" />
  </div>
</template>

<style scoped lang="scss">
// 宽度与内容相同  防止点击空白被勾选
:deep(label.ant-checkbox-wrapper) {
  width: fit-content;
}

// 被挤压到一起了？
:deep(.ant-row) {
  display: block;
}
</style>
