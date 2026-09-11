<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';

import type { Entity } from '#/api/system/tenant/model';

import { ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { cn, getPopupContainer } from '@vben/utils';

import { Form, FormItem, Input, Select, Textarea } from 'ant-design-vue';
import { pick } from 'lodash-es';

import { countryOptionsWithFlag } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';

interface Props {
  /**
   * 不显示间距 边框
   * @default false
   */
  inset?: boolean;
}

defineProps<Props>();

const model = ref({
  contractType: undefined as string | undefined,
  entityName: '',
  address: '',
  licenseNumber: '',
  taxNumber: '',
  intro: '',
  countryCode: undefined as string | undefined,
  domain: '',
  remark: '',
  // 编辑会使用 新增不会用到
  entityId: undefined as string | undefined,
});

const formInstance = ref<FormInstance>();
async function validateForm() {
  await formInstance.value?.validate();
  return model.value;
}

function setFormData(data: typeof model.value) {
  // 只需要存在的字段
  model.value = pick(data, Object.keys(model.value)) as Entity;
}

defineExpose({
  validateForm,
  setFormData,
});

const options = getDictOptions(DictEnum.contract_type);
</script>

<template>
  <div
    :class="
      inset ? 'p-2' : cn('w-full p-4', 'rounded-[6px] border border-dashed')
    "
  >
    <Form :model="model" layout="vertical" ref="formInstance">
      <FormItem
        :label="$t('settings.merchant.contractType')"
        name="contractType"
        :rules="[
          { required: true, message: $t('ui.formRules.selectRequired') },
        ]"
      >
        <Select
          v-model:value="model.contractType"
          :placeholder="$t('ui.formRules.selectRequired')"
          :options="options"
          :get-popup-container="getPopupContainer"
        />
      </FormItem>

      <FormItem
        :label="$t('settings.merchant.companyName')"
        name="entityName"
        :rules="[{ required: true, message: $t('ui.formRules.required') }]"
      >
        <Input
          v-model:value="model.entityName"
          :placeholder="$t('ui.formRules.required')"
          :maxlength="30"
          :show-count="true"
        />
      </FormItem>

      <FormItem
        :label="$t('settings.merchant.companyAddress')"
        name="address"
        :rules="[{ required: true, message: $t('ui.formRules.required') }]"
      >
        <Input
          v-model:value="model.address"
          :placeholder="$t('ui.formRules.required')"
          :maxlength="200"
          :show-count="true"
        />
      </FormItem>

      <FormItem
        :label="$t('settings.merchant.companyCode')"
        name="licenseNumber"
        :rules="[{ required: true, message: $t('ui.formRules.required') }]"
      >
        <Input
          v-model:value="model.licenseNumber"
          :placeholder="$t('ui.formRules.required')"
          :maxlength="30"
          :show-count="true"
        />
      </FormItem>

      <FormItem
        :label="$t('settings.merchant.companyTaxId')"
        name="taxNumber"
        :rules="[{ required: true, message: $t('ui.formRules.required') }]"
      >
        <Input
          v-model:value="model.taxNumber"
          :placeholder="$t('ui.formRules.required')"
          :maxlength="50"
          :show-count="true"
        />
      </FormItem>

      <FormItem
        :label="$t('settings.merchant.companyIntro')"
        name="intro"
        :rules="[{ required: true, message: $t('ui.formRules.required') }]"
      >
        <Textarea
          v-model:value="model.intro"
          :placeholder="$t('ui.formRules.required')"
          :maxlength="200"
          :show-count="true"
        />
      </FormItem>

      <FormItem
        :label="$t('settings.merchant.companyRegisterArea')"
        name="countryCode"
        :rules="[
          { required: true, message: $t('ui.formRules.selectRequired') },
        ]"
      >
        <!--
        options: countryOptionsWithFlag(),
      fieldNames: { label: 'labelWithFlag' },
      showSearch: true,
      optionFilterProp: 'label',
        -->
        <Select
          v-model:value="model.countryCode"
          :placeholder="$t('ui.formRules.selectRequired')"
          :get-popup-container="getPopupContainer"
          :options="countryOptionsWithFlag()"
          :field-names="{ label: 'labelWithFlag' }"
          :show-search="true"
          option-filter-prop="label"
        />
      </FormItem>

      <FormItem
        :label="$t('settings.merchant.officialWebsite')"
        name="domain"
        :rules="[{ required: true, message: $t('ui.formRules.required') }]"
      >
        <Input
          v-model:value="model.domain"
          :placeholder="$t('ui.formRules.required')"
          :maxlength="200"
          :show-count="true"
        />
      </FormItem>

      <FormItem :label="$t('settings.merchant.note')" name="remark">
        <Textarea
          v-model:value="model.remark"
          :placeholder="$t('ui.formRules.required')"
          :maxlength="200"
          :show-count="true"
        />
      </FormItem>
    </Form>
  </div>
</template>
