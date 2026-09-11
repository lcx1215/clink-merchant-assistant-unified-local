<script setup lang="ts">
import { ref } from 'vue';

import { Form, FormItem, Modal, Select, Spin } from 'ant-design-vue';

import { kmsGenerateKey } from '#/api/kms';
import { getDictOptions } from '#/utils/dict';
import { useCopy } from '#/utils/hooks';

defineOptions({
  inheritAttrs: false,
});

const open = defineModel<boolean>('open', { default: false });

// 加载
const loading = ref(false);

// 密钥类型
const keyType = ref('RSA_4096');
const keys = ref<Record<string, string>>({});

function handleCancel() {
  open.value = false;
  keyType.value = 'RSA_4096';
  keys.value = {};
}

async function handleOk() {
  loading.value = true;
  try {
    const records = await kmsGenerateKey(keyType.value);
    keys.value = records;
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

const { copyText } = useCopy();
const keyTypeOptions = getDictOptions('kms_keys_type');
</script>

<template>
  <Modal
    :open="open"
    title="生成密钥"
    ok-text="生成"
    :centered="true"
    :mask-closable="false"
    :confirm-loading="loading"
    @cancel="handleCancel"
    @ok="handleOk"
  >
    <Spin :spinning="loading">
      <div class="mt-5 flex min-h-[350px] flex-col gap-2">
        <Form>
          <FormItem label="密钥类型">
            <Select v-model:value="keyType" :options="keyTypeOptions" />
          </FormItem>
        </Form>
        <div v-if="Object.keys(keys).length > 0" class="flex flex-col gap-4">
          <div
            v-for="[key, value] in Object.entries(keys)"
            :key="key"
            class="relative max-h-[300px] overflow-auto rounded-lg border bg-gray-100 px-3 py-5"
          >
            <a-button size="small" @click="copyText(value)">复制</a-button>
            <div>{{ value }}</div>
          </div>
        </div>
      </div>
    </Spin>
  </Modal>
</template>
