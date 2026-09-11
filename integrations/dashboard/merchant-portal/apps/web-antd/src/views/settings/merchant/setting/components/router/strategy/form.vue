<script setup lang="ts">
import type { FormInstance, Rule } from 'ant-design-vue/es/form';
import type { SelectValue } from 'ant-design-vue/es/select';

import { computed, onMounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { CheckboxGroup, Empty, Form, FormItem, Select } from 'ant-design-vue';
import { merge, pickBy } from 'lodash-es';

import { dictDataInfo } from '#/api/system/dict/dict-data';

import { ALL_VALUE, countryOptionsWithAll } from '../common';
import { handleSearchLabelAndValue, useRouteDictOptions } from '../hook';
import CheckboxContent from './checkbox-content.vue';
import FormLabel from './form-label.vue';

interface Model {
  currencyList: string[];
  acquirerCountryList: string[];
  cardBindingReason: string;
  cardUsage: string[];
  cardTypeList: string[];
  cardBinPrefixList: string[];
  issuerCountryList: string[];
  ipCountryList: string[];
  paymentMethodTypeList: string[];
}

const model = ref<Model>({
  /**
   * 	币种（多个币种场景）
   */
  currencyList: [ALL_VALUE],
  /**
   * 收单国家
   */
  acquirerCountryList: [ALL_VALUE],
  /**
   * 绑卡原因
   */
  cardBindingReason: '',
  /**
   * 绑卡用途
   */
  cardUsage: [ALL_VALUE],
  /**
   * 卡类型
   */
  cardTypeList: [ALL_VALUE],
  /**
   * 卡BIN前缀（前6位）
   */
  cardBinPrefixList: [],
  /**
   * 发卡国家
   */
  issuerCountryList: [ALL_VALUE],
  /**
   * 用户IP所在国家
   */
  ipCountryList: [ALL_VALUE],
  /**
   * 支付方式
   */
  paymentMethodTypeList: [ALL_VALUE],
});

const {
  currencyOptions,
  typeOptions,
  routeCardOptions,
  paymentMethodTypeOptions,
} = useRouteDictOptions();

function handleAllOrValueChange(v: any, field: string) {
  console.log(v);
  // 已经选择了其他的项目
  if (v.length >= 2 && v.includes(ALL_VALUE)) {
    (model.value[field as keyof Model] as string[]) = v.filter(
      (item: string) => item !== ALL_VALUE,
    );
    // 选中all 的情况
    if (v[v.length - 1] === ALL_VALUE) {
      (model.value[field as keyof Model] as string[]) = [ALL_VALUE];
    }
  }
}
// all跟其他选项互斥
function handleAllOrValueChangeForCheckboxGroup(v: any, field: string) {
  const newValue = v as string[];
  const oldValue = model.value[field as keyof Model] as string[];

  // 如果包含ALL
  if (newValue.includes(ALL_VALUE)) {
    // 如果旧值也包含ALL，说明是新增了其他选项 -> 移除ALL
    if (oldValue.includes(ALL_VALUE)) {
      const otherItems = newValue.filter((item) => item !== ALL_VALUE);
      if (otherItems.length > 0) {
        (model.value[field as keyof Model] as string[]) = otherItems;
      } else {
        (model.value[field as keyof Model] as string[]) = [ALL_VALUE];
      }
    } else {
      // 旧值不包含ALL，说明是点击了ALL -> 只保留ALL
      (model.value[field as keyof Model] as string[]) = [ALL_VALUE];
    }
  } else {
    // 不包含ALL，直接赋值
    (model.value[field as keyof Model] as string[]) = newValue;
  }
}

function handleTagChange(value: SelectValue) {
  // 只能为数组 & 6位数字
  model.value.cardBinPrefixList = (value as string[]).filter((item) =>
    /^\d{6}$/.test(item),
  );
}

const selectRequiredRule: Rule[] = [
  {
    required: true,
    message: $t('ui.formRules.selectRequired'),
  },
];

const formInstance = ref<FormInstance>();

function setValues(value: Model) {
  // 提取不为null的字段
  const notNullFieldsObj = pickBy(value, (v) => v !== null);
  const notNullFields = Object.keys(notNullFieldsObj);
  // 设置需要显示的字段
  showFields.value = notNullFields;
  // 合并字段 赋值
  merge(model.value, notNullFieldsObj);
  // model.value = value;
}

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

const options = ref<{ disabled: boolean; label: string; value: string }[]>([]);
// 做禁用处理
const computedOptions = computed(() => {
  return options.value.map((item) => ({
    ...item,
    disabled: showFields.value.includes(item.value),
  }));
});
onMounted(async () => {
  const resp = await dictDataInfo(DictEnum.routing_strategy_rule_conditions);
  options.value = resp.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
    disabled: false,
  }));
});
// 当前选中的条件（需要添加的）
const currentCondition = ref<string[]>([]);
// 需要显示的字段
const showFields = ref<string[]>([]);
function handleAddCondition() {
  currentCondition.value.forEach((current) => {
    // options -
    const found = options.value.find((item) => item.value === current);
    if (found) {
      showFields.value.push(current);
    }
  });
  // reset
  currentCondition.value = [];
}

function handleDeleteCondition(condition: string) {
  const findIndex = showFields.value.indexOf(condition);
  if (findIndex !== -1) {
    showFields.value.splice(findIndex, 1);
  }
}

defineExpose({
  formInstance,
  model,
  setValues,
  showFields,
});
</script>

<template>
  <div>
    <div class="mt-4 flex items-center gap-2">
      <!-- <span class="shrink-0 font-semibold text-black/65">add a condition:</span> -->
      <Select
        v-model:value="currentCondition"
        mode="multiple"
        :placeholder="$t('merchant.strategy.form.addConditionTip')"
        class="w-full"
        :options="computedOptions"
        :get-popup-container="getPopupContainer"
      />
      <a-button
        :disabled="currentCondition.length === 0"
        type="dashed"
        @click="handleAddCondition"
      >
        {{ $t('pages.common.add') }}
      </a-button>
    </div>

    <Form class="mt-6" ref="formInstance" :model="model" layout="vertical">
      <div class="grid grid-cols-1">
        <FormItem
          v-if="showFields.includes('currencyList')"
          name="currencyList"
          :rules="selectRequiredRule"
        >
          <template #label>
            <FormLabel
              :label="$t('merchant.strategy.form.currency')"
              condition-field="currencyList"
              @delete-condition="handleDeleteCondition"
            />
          </template>
          <CheckboxGroup
            class="block"
            :placeholder="$t('ui.formRules.selectRequired')"
            :value="model.currencyList"
            @change="
              (v) => handleAllOrValueChangeForCheckboxGroup(v, 'currencyList')
            "
          >
            <CheckboxContent :options="currencyOptions" />
          </CheckboxGroup>
        </FormItem>

        <FormItem
          v-if="showFields.includes('paymentMethodTypeList')"
          name="paymentMethodTypeList"
          :rules="selectRequiredRule"
        >
          <template #label>
            <FormLabel
              :label="$t('merchant.strategy.form.paymentMethodType')"
              condition-field="paymentMethodTypeList"
              @delete-condition="handleDeleteCondition"
            />
          </template>
          <CheckboxGroup
            class="block"
            :placeholder="$t('ui.formRules.selectRequired')"
            :value="model.paymentMethodTypeList"
            @change="
              (v) =>
                handleAllOrValueChangeForCheckboxGroup(
                  v,
                  'paymentMethodTypeList',
                )
            "
          >
            <CheckboxContent :options="paymentMethodTypeOptions" />
          </CheckboxGroup>
        </FormItem>

        <FormItem
          v-if="showFields.includes('acquirerCountryList')"
          name="acquirerCountryList"
          :rules="selectRequiredRule"
        >
          <template #label>
            <FormLabel
              :label="$t('merchant.strategy.form.acquirerCountry')"
              condition-field="acquirerCountryList"
              @delete-condition="handleDeleteCondition"
            />
          </template>
          <Select
            :placeholder="$t('ui.formRules.selectRequired')"
            v-model:value="model.acquirerCountryList"
            mode="multiple"
            :options="countryOptionsWithAll()"
            :field-names="{ label: 'labelWithFlag' }"
            @change="(v) => handleAllOrValueChange(v, 'acquirerCountryList')"
            :show-search="true"
            option-filter-prop="label"
            :get-popup-container="getPopupContainer"
            :filter-option="handleSearchLabelAndValue"
          />
        </FormItem>

        <!-- <FormItem
          :label="$t('merchant.strategy.form.cardBindingReason')"
          name="cardBindingReason"
        >
          <Input
            v-model:value="model.cardBindingReason"
            :placeholder="$t('ui.formRules.required')"
          />
        </FormItem> -->

        <FormItem
          v-if="showFields.includes('cardUsage')"
          name="cardUsage"
          :rules="selectRequiredRule"
        >
          <template #label>
            <FormLabel
              :label="$t('merchant.strategy.form.cardUsage')"
              condition-field="cardUsage"
              @delete-condition="handleDeleteCondition"
            />
          </template>
          <CheckboxGroup
            class="block"
            :placeholder="$t('ui.formRules.selectRequired')"
            :value="model.cardUsage"
            @change="
              (v) => handleAllOrValueChangeForCheckboxGroup(v, 'cardUsage')
            "
          >
            <CheckboxContent :options="routeCardOptions" />
          </CheckboxGroup>
        </FormItem>

        <FormItem
          v-if="showFields.includes('cardTypeList')"
          name="cardTypeList"
          :rules="selectRequiredRule"
        >
          <template #label>
            <FormLabel
              :label="$t('merchant.strategy.form.cardType')"
              condition-field="cardTypeList"
              @delete-condition="handleDeleteCondition"
            />
          </template>
          <CheckboxGroup
            class="block"
            :placeholder="$t('ui.formRules.selectRequired')"
            :value="model.cardTypeList"
            @change="
              (v) => handleAllOrValueChangeForCheckboxGroup(v, 'cardTypeList')
            "
          >
            <CheckboxContent :options="typeOptions" />
          </CheckboxGroup>
        </FormItem>

        <FormItem
          v-if="showFields.includes('cardBinPrefixList')"
          name="cardBinPrefixList"
          :rules="[{ required: true, message: $t('ui.formRules.required') }]"
        >
          <template #label>
            <FormLabel
              :label="$t('merchant.strategy.form.cardBinPrefix')"
              condition-field="cardBinPrefixList"
              @delete-condition="handleDeleteCondition"
            />
          </template>
          <template #extra>
            <div class="mt-1">
              {{ $t('merchant.strategy.form.cardBinPrefixTip') }}
            </div>
          </template>
          <Select
            :placeholder="$t('ui.formRules.selectRequired')"
            v-model:value="model.cardBinPrefixList"
            mode="tags"
            @change="handleTagChange"
            :get-popup-container="getPopupContainer"
            :dropdown-style="{ '--cardBinPrefixList': 0 }"
          />
        </FormItem>

        <FormItem
          v-if="showFields.includes('issuerCountryList')"
          name="issuerCountryList"
          :rules="selectRequiredRule"
        >
          <template #label>
            <FormLabel
              :label="$t('merchant.strategy.form.issuerCountry')"
              condition-field="issuerCountryList"
              @delete-condition="handleDeleteCondition"
            />
          </template>
          <Select
            :placeholder="$t('ui.formRules.selectRequired')"
            v-model:value="model.issuerCountryList"
            mode="multiple"
            :options="countryOptionsWithAll()"
            :field-names="{ label: 'labelWithFlag' }"
            @change="(v) => handleAllOrValueChange(v, 'issuerCountryList')"
            :show-search="true"
            option-filter-prop="label"
            :get-popup-container="getPopupContainer"
            :filter-option="handleSearchLabelAndValue"
          />
        </FormItem>

        <FormItem
          v-if="showFields.includes('ipCountryList')"
          name="ipCountryList"
          :rules="selectRequiredRule"
        >
          <template #label>
            <FormLabel
              :label="$t('merchant.strategy.form.ipCountry')"
              condition-field="ipCountryList"
              @delete-condition="handleDeleteCondition"
            />
          </template>
          <Select
            :placeholder="$t('ui.formRules.selectRequired')"
            v-model:value="model.ipCountryList"
            mode="multiple"
            :options="countryOptionsWithAll()"
            :field-names="{ label: 'labelWithFlag' }"
            @change="(v) => handleAllOrValueChange(v, 'ipCountryList')"
            :show-search="true"
            option-filter-prop="label"
            :get-popup-container="getPopupContainer"
            :filter-option="handleSearchLabelAndValue"
          />
        </FormItem>
      </div>
    </Form>

    <div v-if="showFields.length === 0">
      <Empty :image="simpleImage" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
/**
去除卡BIN前缀（前6位）的下拉
*/
:deep(div[style*='--cardBinPrefixList']) {
  display: none;
}

:deep(label[for]) {
  width: 100%;
}

:deep(.ant-form-item) {
  @apply shadow-md;

  padding: 12px;
  // 给校验信息预留的空间
  padding-bottom: 24px;
  border: 1px solid #d9d9d9;
  border-radius: 6px;
}
</style>
