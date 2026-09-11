<script setup lang="ts">
import type { FormInstance, RuleObject } from 'ant-design-vue/es/form';

import { ref } from 'vue';

import { Empty, Form, FormItem, Input, message, Select } from 'ant-design-vue';
import { uniqBy, uniqueId } from 'lodash-es';

import { dictLanguageOptions } from './data';

defineOptions({
  name: 'DictLanguageForm',
});

interface DictFormItem {
  /**
   * 用于form v-for遍历使用
   */
  formId: string;
  /**
   * 标签
   */
  label: string;
  /**
   * 语言
   */
  language: string | undefined;
}

// 校验规则
const rules: { [key: string]: RuleObject[] } = {
  label: [{ required: true, message: '请输入字典标签', trigger: 'blur' }],
  language: [{ required: true, message: '请选择语言', trigger: 'change' }],
};

// 表单instance 数组
const formInstance = ref<FormInstance[] | null>(null);

// 默认给一个default输入
const languageList = ref<DictFormItem[]>([
  {
    formId: uniqueId(),
    label: '',
    language: 'zh',
  },
]);

function handleAdd() {
  // 检测是否大于languageOptionslength
  if (languageList.value.length >= dictLanguageOptions.length) {
    message.destroy();
    message.info('支持的语言数量已达上限, 无法添加更多');
    return;
  }
  languageList.value.push({
    formId: uniqueId(),
    label: '',
    language: undefined,
  });
}

function handleDelete(formId: string) {
  languageList.value = languageList.value.filter(
    (item) => item.formId !== formId,
  );
}

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;
async function validateForm() {
  console.log(formInstance.value);
  if (!formInstance.value) {
    const msg = '请先添加字典标签';
    message.error(msg);
    throw new Error(msg);
  }
  // 校验表单
  for (const instance of formInstance.value) {
    await instance.validate();
  }
  // 校验是否存在相同的Language
  // 去重后判断Length
  const sameLanguage =
    uniqBy(languageList.value, (o) => o.language).length !==
    languageList.value.length;
  if (sameLanguage) {
    const msg = '存在相同的语言, 请修改';
    message.error(msg);
    throw new Error(msg);
  }
  // message.success('校验成功');
  const list = languageList.value.map((item) => {
    return {
      language: item.language,
      label: item.label,
    };
  });
  return list;
}

function setCurrentLanguageList(list: Omit<DictFormItem, 'formId'>[]) {
  languageList.value = list.map((item) => {
    return {
      formId: uniqueId(),
      ...item,
    };
  });
}

defineExpose({
  validateForm,
  setCurrentLanguageList,
});
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex items-center justify-between">
      <span class="ml-2 font-medium">字典标签添加</span>
      <a-button type="dashed" @click="handleAdd">新增</a-button>
    </div>
    <div v-if="languageList.length > 0" class="grid grid-cols-2 gap-4">
      <div
        class="rounded-lg border p-4"
        v-for="item in languageList"
        :key="item.formId"
      >
        <Form ref="formInstance" :rules="rules" :model="item">
          <FormItem label="标签" name="label">
            <Input
              v-model:value="item.label"
              placeholder="请输入"
              allow-clear
            />
          </FormItem>
          <FormItem label="语言" name="language">
            <Select
              v-model:value="item.language"
              placeholder="请选择"
              :options="dictLanguageOptions"
            />
          </FormItem>
        </Form>
        <!-- 大于1才允许删除 -->
        <div v-if="languageList.length > 1" class="flex justify-end">
          <a-button
            size="small"
            type="primary"
            danger
            @click="handleDelete(item.formId)"
          >
            删除
          </a-button>
        </div>
      </div>
    </div>
    <Empty class="mt-2" v-else :image="simpleImage" />
    <!-- debug使用 -->
    <a-button v-if="false" @click="validateForm">校验</a-button>
  </div>
</template>
