<!-- eslint-disable unicorn/prefer-ternary -->
<script setup lang="ts">
import type { ChangeEvent } from 'ant-design-vue/es/_util/EventInterface';
import type { SelectValue } from 'ant-design-vue/es/select';

import type { Price, RecurringDetails } from '#/api/product/price';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Input, InputGroup, Modal, Select } from 'ant-design-vue';
import { cloneDeep, pick, uniqueId } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { priceAdd, priceConfig, priceInfo, priceUpdate } from '#/api/product';

import { RECURRING_PRICING_MODELS } from '../common';
import { currencyOptions } from '../currency';
import { freeUnitOptions, priceDrawerSchema } from '../data';
import {
  setupCurrencyLimit,
  setupFreeTrialDaysRule,
} from './price-drawer-helper';
import PriceDynamicsForm from './price-dynamics-form.vue';

interface Emits {
  submit: [
    callbackData: {
      isEdit: boolean;
      // 必须带defaultPrice参数 否则会显示不正常
      record: Price;
    },
  ];
}

const emit = defineEmits<Emits>();

interface ModalProps {
  productId?: string;
  priceId?: string;
  isEdit: boolean;
  defaultPrice?: string;
  localData: Price;
}

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value
    ? $t('product.priceForm.edit')
    : $t('product.priceForm.add');
});

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    labelWidth: 100,
    labelClass: 'w-fit',
  },
  schema: priceDrawerSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
});

const priceDynamicsFormRef = ref<InstanceType<typeof PriceDynamicsForm>>();
const [BasicDrawer, drawerApi] = useVbenDrawer({
  onConfirm: handleConfirm,
  onClosed: handleClosed,
  destroyOnClose: true,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { productId, priceId, isEdit, defaultPrice, localData } =
      drawerApi.getData() as ModalProps;
    // 是否为编辑
    isUpdate.value = isEdit;
    console.log(drawerApi.getData());

    let record = localData ?? {};
    // priceId & productId有值 说明已经落库了 从后台获取
    if (priceId && productId) {
      record = await priceInfo(priceId);
    }
    await formApi.setFieldValue('priceId', priceId);
    await formApi.setFieldValue('productId', productId);
    const { priceType, unitAmount, recurringDetails, currency, extInfoBo } =
      record;
    if (priceType) {
      await formApi.setFieldValue('priceType', priceType);
    }
    if (unitAmount) {
      /**
       * 内部校验规则为string 需要数据类型保持一致(后台返回为number)
       */
      await formApi.setFieldValue('unitAmount', String(unitAmount));
    }
    if (currency) {
      await formApi.setFieldValue('currency', currency);
    }
    // 定价周期
    if (recurringDetails) {
      const {
        interval,
        interval_count,
        trial_period_days,
        pricing_model,
        transform_quantity,
      } = recurringDetails;
      // 周期
      if (interval) {
        await formApi.setFieldValue('interval', interval);
      }
      if (interval === 'custom') {
        await formApi.setFieldValue('intervalCount', interval_count ?? 1);
      }
      // 试用天数
      if (trial_period_days) {
        await formApi.setFieldValue('trialDays', String(trial_period_days));
      }
      // 是否有免费订阅 设置字段
      if (trial_period_days && trial_period_days > 0) {
        await formApi.setFieldValue('hasTrial', true);
      }

      // 定价模式 有才赋值
      if (pricing_model) {
        await formApi.setFieldValue('tiersMode', pricing_model);
      }

      // 套餐定价 数量
      if (pricing_model === RECURRING_PRICING_MODELS.PER_SEAT) {
        const { divideBy } = transform_quantity ?? {};
        await formApi.setFieldValue('divideBy', String(divideBy));
      }
    }
    // 通过priceId确定是否为默认价格 需要priceId存在
    await formApi.setFieldValue(
      'isDefaultPrice',
      priceId && defaultPrice === priceId,
    );

    /** extInfoBo需要做转换 */
    if (extInfoBo) {
      const { priceCurrencyOptions } = extInfoBo;
      const list = Object.entries(priceCurrencyOptions ?? {}).map(([k, v]) => ({
        // 唯一ID
        _id: uniqueId(),
        currency: k,
        unitAmount: String(v.unitAmount),
      }));
      priceDynamicsFormRef.value?.setCurrentPrice(list);
    } else {
      priceDynamicsFormRef.value?.setCurrentPrice([]);
    }

    // 金额限制
    const configResp = await priceConfig();
    await Promise.all([
      setupCurrencyLimit(configResp, formApi),
      setupFreeTrialDaysRule(configResp, formApi),
    ]);

    drawerApi.drawerLoading(false);
  },
});

async function handleClosed() {
  await formApi.resetForm();
}

async function handleConfirm() {
  try {
    drawerApi.lock(true);

    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    const {
      interval,
      hasTrial,
      trialDays,
      isDefaultPrice,
      productId,
      tiersMode,
      divideBy,
      intervalCount,
    } = data;
    const requestData: any = pick(data, [
      'currency',
      'unitAmount',
      'priceType',
      'isDefaultPrice',
      'priceId',
      'productId',
    ]);
    // 订阅周期信息

    const recurringDetails: RecurringDetails = {};

    if (data.priceType === 'SUBSCRIBE') {
      // requestData.recurringDetails = JSON.stringify({
      //   interval,
      //   trial_period_days: hasTrial ? trialDays : 0,
      // });
      // 订阅周期
      recurringDetails.interval = interval;
      if (interval === 'custom') {
        recurringDetails.interval_count = Number(intervalCount);
      }
      // 试用天数
      recurringDetails.trial_period_days = hasTrial ? trialDays : 0;
      // 定价模式
      recurringDetails.pricing_model = tiersMode;
      // 如果为套餐定价 需要加上参数
      if (tiersMode === RECURRING_PRICING_MODELS.PER_SEAT) {
        // 目前只需要 数量
        recurringDetails.transform_quantity = {
          divideBy,
          // TODO: 写死
          round: 'UP',
        };
      }
    }
    // 赋值 recurringDetails
    requestData.recurringDetails = recurringDetails;

    // 校验子表单
    const subPriceForm = await priceDynamicsFormRef.value?.validatePrice();
    console.log(subPriceForm);
    // 添加子表单参数 奇怪的数据结构...
    const priceCurrencyOptions: Record<string, any> = {};
    (subPriceForm ?? []).forEach((item) => {
      priceCurrencyOptions[item.currency!] = {
        unitAmount: item.unitAmount!,
      };
    });
    requestData.extInfoBo = {
      priceCurrencyOptions,
    };

    // 通过productId确定是本地修改(未新建产品本地情况) 还是存在产品(后台)
    if (productId) {
      // 编辑需要二次确认
      Modal.confirm({
        title: $t('pages.common.tip'),
        content: $t('product.editConfirm'),
        centered: true,
        onOk: async () => {
          const record = await (isUpdate.value
            ? priceUpdate(requestData)
            : priceAdd(requestData));
          // 必须包含isDefaultPrice
          record.isDefaultPrice = isDefaultPrice;
          emit('submit', {
            isEdit: isUpdate.value,
            record,
          });
          // close drawer
          drawerApi.close();
        },
      });
    } else {
      console.log(requestData);
      // 本地数据 已经带了defaultPrice 不需要set
      emit('submit', { isEdit: isUpdate.value, record: requestData });
      drawerApi.close();
    }
  } catch (error) {
    console.warn(error);
  } finally {
    drawerApi.unlock();
  }
}

const handleTrialDaysChange = (e: ChangeEvent) => {
  formApi.setFieldValue('trialDays', e.target.value);
};

const currentCurrencySymbol = computed(() => {
  const currentCurrency = formApi.form.values.currency;
  const currency = currencyOptions.find(
    (item) => item.value === currentCurrency,
  );
  return currency?.symbol ?? '';
});
const handleCurrencyChange = (value: SelectValue) => {
  formApi.setFieldValue('currency', value);
  // 精度不一致 需要清空
  formApi.setFieldValue('unitAmount', undefined);
};
const handleUnitAmountChange = (e: ChangeEvent) => {
  formApi.setFieldValue('unitAmount', e.target.value);
};
</script>

<template>
  <BasicDrawer :title="title" class="w-[600px]">
    <BasicForm>
      <template #unitAmount>
        <InputGroup class="!flex w-full" compact>
          <Input
            allow-clear
            :value="formApi.form.values.unitAmount"
            class="!flex flex-1"
            :prefix="currentCurrencySymbol"
            :placeholder="$t('ui.formRules.required')"
            @change="handleUnitAmountChange"
          />
          <Select
            class="w-24"
            :value="formApi.form.values.currency"
            :options="currencyOptions"
            @change="handleCurrencyChange"
          />
        </InputGroup>
      </template>
      <!-- 拓展币种 -->
      <template #extInfoBo>
        <PriceDynamicsForm
          ref="priceDynamicsFormRef"
          :parent-currency="formApi.form.values.currency"
        />
      </template>
      <template #trialDays>
        <InputGroup class="!flex w-full" compact>
          <Input
            :placeholder="$t('ui.formRules.required')"
            :value="formApi.form.values.trialDays"
            class="flex-1"
            @change="handleTrialDaysChange"
          />
          <Select class="w-24" value="Days" :options="freeUnitOptions()" />
        </InputGroup>
      </template>
    </BasicForm>
  </BasicDrawer>
</template>
