<script setup lang="ts">
import type { ChannelPaymentAction } from '#/api/system/balance/billing/model';

import { nextTick, ref } from 'vue';

import { Modal, Spin } from 'ant-design-vue';

import { $t } from '#/locales';

import { resolveThreeDsMethod } from './three-ds-action';

/**
 * 3DS 验证弹窗：iframe 内加载银行验证页。
 * GET 方式直接把 redirectUrl 设为 iframe.src；
 * POST 方式动态建 form 提交到命名 iframe（部分银行页需 POST 参数才打开）。
 * 本组件只负责“承载银行页让用户完成验证”，不做结果确认——
 * 结果由父组件轮询 refresh 接口判定（后端在回调地址侧 confirm）。
 */
const emit = defineEmits<{
  /** 用户主动关闭弹窗（放弃验证） */
  (e: 'cancel'): void;
}>();

const open = ref(false);
const loading = ref(true);
// 命名 iframe 供 POST form.target 指向
const IFRAME_NAME = 'clink3dsIframe';

function submitPostForm(action: ChannelPaymentAction) {
  const form = document.createElement('form');
  form.action = action.redirectUrl ?? '';
  form.method = 'post';
  form.target = IFRAME_NAME;
  if (action.postData) {
    Object.entries(action.postData).forEach(([key, value]) => {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = key;
      input.value = value;
      form.append(input);
    });
  }
  document.body.append(form);
  form.submit();
  form.remove();
}

const iframeSrc = ref<string>('');
const pendingPostAction = ref<ChannelPaymentAction | null>(null);

/** 打开 3DS 弹窗，按 action.method 决定 GET(src) / POST(表单提交) */
function openModal(action: ChannelPaymentAction) {
  const method = resolveThreeDsMethod(action.method);
  loading.value = true;
  iframeSrc.value = '';
  pendingPostAction.value = null;
  if (method === 'POST') {
    // POST：先开弹窗，等 iframe 挂载后再提交表单
    pendingPostAction.value = action;
    open.value = true;
    nextTick(() => {
      if (pendingPostAction.value) {
        submitPostForm(pendingPostAction.value);
      }
    });
  } else {
    // GET（默认）：直接把银行页设为 iframe src
    iframeSrc.value = action.redirectUrl ?? '';
    open.value = true;
  }
}

function closeModal() {
  open.value = false;
  loading.value = false;
  iframeSrc.value = '';
  pendingPostAction.value = null;
}

function handleCancel() {
  closeModal();
  emit('cancel');
}

function onIframeLoad() {
  loading.value = false;
}

defineExpose({ open: openModal, close: closeModal });
</script>

<template>
  <Modal
    :open="open"
    centered
    :footer="null"
    :width="600"
    :mask-closable="false"
    :destroy-on-close="true"
    :title="$t('balance.monthlyBills.payment.threeDs.title')"
    @cancel="handleCancel"
  >
    <div class="mb-2 text-sm text-[#5b6270]">
      {{ $t('balance.monthlyBills.payment.threeDs.tip') }}
    </div>
    <Spin :spinning="loading" size="large">
      <iframe
        :src="iframeSrc || undefined"
        :name="IFRAME_NAME"
        class="h-[560px] w-full border-none"
        title="3ds"
        @load="onIframeLoad"
      ></iframe>
    </Spin>
  </Modal>
</template>
