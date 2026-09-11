<script setup lang="ts">
import type { RuleObject } from 'ant-design-vue/es/form';

import { reactive, ref, toValue } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cloneDeep, getPopupContainer } from '@vben/utils';

import { Alert, Form, FormItem, Input, Select, Textarea } from 'ant-design-vue';

import { getCurrentRefundableAmount, refundOrder } from '#/api/order';
import { getDictOptions } from '#/utils/dict';

import { currencyOptions } from '../product/currency';

interface Emits {
  /**
   * @param refundOrderId 退款单id 不为空的话需要轮训处理
   */
  reload: [refundOrderId?: null | string];
}

const emit = defineEmits<Emits>();

interface FormValues {
  refundAmount: string | undefined;
  refundCurrency: string | undefined;
  refundReasonType: string | undefined;
  remark: string | undefined;
}

const defaultValues: FormValues = {
  refundAmount: undefined,
  refundCurrency: undefined,
  refundReasonType: undefined, // 必填
  remark: undefined, // 非必填
};

const formValues = ref<FormValues>({ ...defaultValues });

interface ModalProps {
  fullRefundOnly?: boolean;
  orderId: string;
  refundCurrency: string;
}

type AntdFormRules<T> = Partial<Record<keyof T, RuleObject[]>> & {
  [key: string]: RuleObject[];
};

const formRules = reactive<AntdFormRules<typeof defaultValues>>({
  refundAmount: [
    {
      required: true,
      message: $t('transaction.refound.refoundAmountRequired'),
      trigger: 'blur',
    },
  ],
  refundReasonType: [
    {
      required: true,
      message: $t('ui.formRules.selectRequired'),
      trigger: ['change', 'blur'],
    },
  ],
});

const refoundAmountPlaceholder = ref($t('ui.formRules.required'));
const refoundInputDisabled = ref(false);
const fullRefundOnly = ref(false);

const [BasicModal, modalApi] = useVbenModal({
  title: $t('transaction.refound.title'),
  class: 'min-h-[400px]',
  fullscreenButton: false,
  onClosed: handleClose,
  onConfirm: handleSubmit,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const data = modalApi.getData() as ModalProps;
    const { refundCurrency, orderId } = data;
    fullRefundOnly.value = Boolean(data.fullRefundOnly);
    formValues.value.refundCurrency = refundCurrency;

    const maxRefoundAmount = await getCurrentRefundableAmount(orderId);
    const maxRefoundAmountNumber = maxRefoundAmount;
    if (fullRefundOnly.value) {
      formValues.value.refundAmount = String(maxRefoundAmount);
    }

    // 为0 禁用输入框
    // else 设置最大校验规则
    if (maxRefoundAmountNumber === 0) {
      refoundInputDisabled.value = true;
      refoundAmountPlaceholder.value = $t(
        'transaction.refound.noRefoundAmount',
      );
    } else {
      // formRules.refundAmount![1] = {
      //   min: 0.01,
      //   type: 'number',
      //   max: maxRefoundAmountNumber,
      //   message: $t('transaction.refound.maxRefoundAmount', [maxRefoundAmount]),
      // };
      formRules.refundAmount![0] = {
        required: true,
        validator(_, value) {
          const v = String(value);

          // 获取货币允许的小数点
          const currencyInfo = currencyOptions.find(
            (item) => item.value === refundCurrency,
          );

          if (!currencyInfo || !v || v === '0') {
            return Promise.reject($t('ui.formRules.required'));
          }

          // 先校验数字
          // 判断是否为`数字/带小数数字`
          if (!/^\d+(?:\.\d+)?$/.test(v)) {
            return Promise.reject($t('product.productCurrencyValidation'));
          }

          // 判断是否符合小数点要求
          const minUnit = currencyInfo.minUnit;
          // 需要判断value不能带小数点的情况 即minUnit为0
          // 小数点为0 校验是否为纯数字
          if (minUnit === 0 && !/^\d+$/.test(v)) {
            return Promise.reject($t('product.productCurrencyValidation'));
          }
          // 不需要校验小数点
          if (minUnit !== 0) {
            // 判断是否符合小数点要求
            const valid = new RegExp(`^\\d+(\\.\\d{1,${minUnit}})?$`).test(v);
            if (!valid) {
              return Promise.reject($t('product.productCurrencyValidation'));
            }
          }

          if (Number(v) > maxRefoundAmountNumber) {
            return Promise.reject(
              $t('transaction.refound.maxRefoundAmount', [maxRefoundAmount]),
            );
          }

          return Promise.resolve();
        },
      };
      refoundAmountPlaceholder.value = $t(
        'transaction.refound.maxRefoundAmount',
        [maxRefoundAmount],
      );
    }

    modalApi.modalLoading(false);
  },
});

const { validateInfos, validate, resetFields } = Form.useForm(
  formValues,
  formRules,
);

async function handleSubmit() {
  try {
    modalApi.modalLoading(true);
    await validate();

    const data: any = cloneDeep(toValue(formValues));
    const { orderId } = modalApi.getData() as ModalProps;
    data.orderId = orderId;

    const requestData = {
      orderId,
      // 暂时没有这个字段
      // refundMerchantOrderId: '',
      refundAmount: data.refundAmount,
      remark: data.remark,
      refundOrderExtra: {
        refundReasonType: data.refundReasonType,
      },
    };
    console.log('requestData', requestData);

    const refundResp = await refundOrder(requestData);
    // 是否需要轮训刷新订单状态
    let refundOrderId: null | string = null;
    /**
     * status为12 将退款ID作为回调参数 需要轮询处理
     */
    if (refundResp && refundResp.status === 12) {
      refundOrderId = refundResp.refundOrderId;
    }
    emit('reload', refundOrderId);
    handleClose();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.modalLoading(false);
  }
}

function handleClose() {
  modalApi.close();
  formValues.value = { ...defaultValues };
  refoundAmountPlaceholder.value = $t('ui.formRules.required');
  refoundInputDisabled.value = false;
  fullRefundOnly.value = false;
  resetFields();
}
// 退款字典
const reasonOptions = getDictOptions(DictEnum.clink_refund_reason);
</script>

<template>
  <BasicModal>
    <Alert class="mb-4" show-icon type="info">
      <template #message>
        {{ $t('transaction.refound.tip') }}
        <a
          class="text-primary cursor-pointer"
          href="https://docs.clinkbill.com/guides/resources/refund"
          target="_blank"
        >
          {{ $t('transaction.refound.learnMore') }}
        </a>
      </template>
    </Alert>
    <Form class="mr-6" :label-col="{ span: 5 }">
      <FormItem
        v-if="!fullRefundOnly"
        :label="$t('transaction.refound.title')"
        v-bind="validateInfos.refundAmount"
      >
        <Input
          :disabled="refoundInputDisabled"
          v-model:value="formValues.refundAmount"
          :placeholder="refoundAmountPlaceholder"
        >
          <template #addonAfter>
            <span>{{ formValues.refundCurrency }}</span>
          </template>
        </Input>
      </FormItem>
      <FormItem
        :label="$t('transaction.refound.reason')"
        v-bind="validateInfos.refundReasonType"
      >
        <Select
          :get-popup-container="getPopupContainer"
          :options="reasonOptions"
          v-model:value="formValues.refundReasonType"
          :placeholder="$t('ui.formRules.selectRequired')"
        />
      </FormItem>
      <FormItem
        :label="$t('transaction.refound.remark')"
        v-bind="validateInfos.remark"
      >
        <Textarea
          v-model:value="formValues.remark"
          :placeholder="$t('ui.formRules.required')"
          :maxlength="499"
          :show-count="true"
        />
      </FormItem>
    </Form>
  </BasicModal>
</template>
