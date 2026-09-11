<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';

import { ref, useTemplateRef } from 'vue';

import { Form, FormItem, Modal, Spin, Textarea } from 'ant-design-vue';

import { kmsEncryptWithSalt } from '#/api/kms';
import { useCopy } from '#/utils/hooks';

const formValues = ref({
  salt: '',
});

const formInstance = useTemplateRef<FormInstance>('formInstance');

const { copyText } = useCopy();

const loading = ref(false);
async function handleSubmit() {
  try {
    if (!formInstance.value) {
      return;
    }
    loading.value = true;
    const { salt } = await formInstance.value.validate();
    const content = await kmsEncryptWithSalt(salt);
    handleCancel();
    Modal.success({
      title: '结果',
      content,
      okText: '复制并关闭',
      onOk: async () => {
        copyText(content);
        Modal.destroyAll();
      },
    });
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

const open = ref(false);

function handleCancel() {
  open.value = false;
  formValues.value.salt = '';
}

function openModal() {
  open.value = true;
}

defineExpose({
  openModal,
});
</script>

<template>
  <Modal
    title="盐值加密"
    class="w-[500px]"
    :open="open"
    centered
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <Spin :spinning="loading">
      <Form :model="formValues" ref="formInstance">
        <FormItem :rules="[{ required: true }]" name="salt">
          <Textarea
            placeholder="请输入Base64文本"
            allow-clear
            v-model:value="formValues.salt"
            auto-size
          />
        </FormItem>
      </Form>
    </Spin>
  </Modal>
</template>
