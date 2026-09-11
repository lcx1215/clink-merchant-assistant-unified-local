<!-- eslint-disable no-use-before-define -->
<script setup lang="ts">
import type { UploadChangeParam, UploadFile } from 'ant-design-vue';
import type {
  RcFile,
  UploadRequestOption,
} from 'ant-design-vue/es/vc-upload/interface';

import type { PropType } from 'vue';

import type { AxiosProgressEvent, UploadResult } from '#/api';

import { computed, nextTick } from 'vue';

import { $t } from '@vben/locales';

import { UploadOutlined } from '@ant-design/icons-vue';
import { message, Modal, Upload } from 'ant-design-vue';

import { uploadApi } from '#/api';
import pdfLogo from '#/assets/pdf.png';

import { useImagePreview } from './preview';

defineOptions({
  name: 'CompanyUpload',
});

const props = withDefaults(
  defineProps<{
    maxCount?: number;
    maxSize?: number;
  }>(),
  {
    maxCount: 1,
    maxSize: 15,
  },
);

const emit = defineEmits<{ remove: [UploadFile]; success: [] }>();

type UploadType = 'tenant_file_image' | 'tenant_file_pdf';

const fileList = defineModel('value', {
  type: Array as PropType<UploadFile[]>,
  required: true,
});

// ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf']
const defaultFileAccept = ['pdf'];
// 只支持拓展名 不支持文件头
const currentAccept = computed(() => {
  return defaultFileAccept.map((item) => `.${item}`).join(',');
});

/**
 * 上传前文件类型/大小校验
 * @param file file
 */
async function handleBeforeUpload(file: RcFile) {
  // 判断文件大小
  if (file.size > props.maxSize * 1024 * 1024) {
    const msg = $t('settings.company.file.sizeLimit', [props.maxSize]);
    message.warn(msg);
    // 删除文件
    setTimeout(() => {
      fileList.value = fileList.value.filter((item) => item.uid !== file.uid);
    });
    return false;
  }
  return file;
}

async function customRequest(info: UploadRequestOption) {
  try {
    // 前置已经做了文件校验 这里直接判断
    const uploadType: UploadType = (info.file as File).type.includes('image/')
      ? 'tenant_file_image'
      : 'tenant_file_pdf';

    // 进度条事件
    const progressEvent: AxiosProgressEvent = (e) => {
      const percent = Math.trunc((e.loaded / e.total!) * 100);
      info.onProgress!({ percent });
    };

    const resp: UploadResult = await uploadApi(info.file as File, {
      otherData: { UploadType: uploadType },
      onUploadProgress: progressEvent,
    });
    // 由handleChange触发emit
    info?.onSuccess?.(resp);
    // message.success($t('settings.company.file.uploadSuccess'));
  } catch (error) {
    console.error(error);
    info?.onError?.(new Error($t('settings.company.file.uploadFail')));
    // 找到对应info.file.uid的item 删除上传失败的文件
    fileList.value = fileList.value.filter(
      (item) => item.uid !== (info.file as RcFile).uid,
    );
  }
}

/**
 * 图片预览
 */
const {
  previewVisible,
  previewImage,
  previewTitle,
  handleCancel,
  handlePreview,
} = useImagePreview();

async function handleRemove(file: UploadFile) {
  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      title: $t('pages.common.tip'),
      content: $t('settings.company.file.confirmDelete'),
      centered: true,
      okButtonProps: {
        danger: true,
      },
      onOk() {
        resolve(true);
        emit('remove', file);
      },
      onCancel() {
        return false;
      },
    });
  });
}

async function handleChange(info: UploadChangeParam) {
  // 上传成功 做转换
  if (info.file.status === 'done') {
    // 不加nextTick lastIndex获取为uploading状态
    await nextTick();
    fileList.value.forEach((item) => {
      if (item && item.status === 'done' && item.response) {
        const { ossId, url } = item.response as UploadResult;
        item.thumbUrl = url;
        // 回填真实 url：否则下游（KYB 回显 hydratePreviewUrls）见 url 为空会重复走 ossInfo 换取
        item.url = url;
        // pdf预览图的处理
        if (info.file.type?.includes('application/pdf')) {
          item.thumbUrl = pdfLogo;
        }
        item.uid = ossId;
      }
    });
    emit('success');
  }
}
</script>

<!--
只允许上传图片/pdf
-->
<template>
  <div>
    <Upload
      v-model:file-list="fileList"
      list-type="picture"
      :accept="currentAccept"
      :max-count="maxCount"
      :before-upload="handleBeforeUpload"
      :custom-request="customRequest"
      @preview="handlePreview"
      @remove="handleRemove"
      @change="handleChange"
    >
      <!-- 使用invisible而不是displaynone， 为了保持一个占位高度 -->
      <!--  hidden: fileList.length === maxCount, -->
      <span> <UploadOutlined /> {{ $t('settings.company.file.upload') }} </span>
    </Upload>
    <Modal
      :open="previewVisible"
      :title="previewTitle"
      :footer="null"
      @cancel="handleCancel"
    >
      <img
        alt="preview"
        class="pointer-events-none w-full"
        :src="previewImage"
      />
    </Modal>
  </div>
</template>
