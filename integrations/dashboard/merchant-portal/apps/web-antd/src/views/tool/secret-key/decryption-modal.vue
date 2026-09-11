<!-- eslint-disable no-use-before-define -->
<script setup lang="ts">
import type { TextAreaProps } from 'ant-design-vue';
import type { RuleObject } from 'ant-design-vue/es/form';

import type { EncryptOrDecryptReqParams, KmsInfo } from '#/api/kms/model';

import { reactive, ref } from 'vue';

import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons-vue';
import { Form, FormItem, Modal, Spin, Textarea, Tooltip } from 'ant-design-vue';

import { kmsDecrypt, kmsEncrypt, kmsInfo } from '#/api/kms';

const open = defineModel<boolean>('open', { default: false });

const loading = ref(false);
const currentKmsInfo = ref<KmsInfo | null>(null);
async function openModal(id: string) {
  loading.value = true;
  clearValidate();

  open.value = true;
  currentKmsInfo.value = await kmsInfo(id);

  loading.value = false;
}

defineExpose({
  openModal,
});

const textAreaProps: TextAreaProps = {
  rows: 8,
  allowClear: true,
};

const formValue = reactive({
  plaintext: '',
  ciphertext: '',
});

function handleCancel() {
  formValue.plaintext = '';
  formValue.ciphertext = '';
  open.value = false;
  currentKmsInfo.value = null;
}

const formRules = reactive<{ [key: string]: RuleObject[] }>({
  plaintext: [{ required: true, message: '请输入明文' }],
  ciphertext: [{ required: true, message: '请输入密文' }],
});

const { validateInfos, validate, clearValidate } = Form.useForm(
  formValue,
  formRules,
);

// 加密
async function handleEncryption() {
  clearValidate();
  await validate(['plaintext']);
  // 接口
  if (!currentKmsInfo.value) {
    return;
  }
  const requestData: EncryptOrDecryptReqParams = {
    keyName: currentKmsInfo.value.name,
    keyVersion: currentKmsInfo.value.version,
    data: formValue.plaintext,
  };
  const resp = await kmsEncrypt(requestData);
  formValue.ciphertext = resp;
}

// 解密
async function handleDecryption() {
  clearValidate();
  await validate(['ciphertext']);
  // 接口
  if (!currentKmsInfo.value) {
    return;
  }
  const requestData: EncryptOrDecryptReqParams = {
    keyName: currentKmsInfo.value.name,
    keyVersion: currentKmsInfo.value.version,
    data: formValue.ciphertext,
  };
  const resp = await kmsDecrypt(requestData);
  formValue.plaintext = resp;
}
</script>

<template>
  <Modal
    title="密钥加解密"
    :open="open"
    :footer="null"
    width="50%"
    centered
    @cancel="handleCancel"
  >
    <Spin :spinning="loading">
      <Form class="mt-5" layout="vertical">
        <div class="flex">
          <FormItem class="flex-1" v-bind="validateInfos.plaintext">
            <Textarea
              v-bind="textAreaProps"
              placeholder="请输入明文"
              v-model:value="formValue.plaintext"
            />
          </FormItem>
          <div class="mx-5 flex flex-col justify-center gap-6">
            <Tooltip placement="top" title="加密">
              <a-button size="small" @click="handleEncryption">
                <ArrowRightOutlined />
              </a-button>
            </Tooltip>
            <Tooltip placement="top" title="解密">
              <a-button size="small" @click="handleDecryption">
                <ArrowLeftOutlined />
              </a-button>
            </Tooltip>
          </div>
          <FormItem class="flex-1" v-bind="validateInfos.ciphertext">
            <Textarea
              v-bind="textAreaProps"
              placeholder="请输入密文"
              v-model:value="formValue.ciphertext"
            />
          </FormItem>
        </div>
      </Form>
    </Spin>
  </Modal>
</template>
