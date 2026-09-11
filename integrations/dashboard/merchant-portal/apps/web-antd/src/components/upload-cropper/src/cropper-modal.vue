<script lang="ts" setup>
import type { PropType } from 'vue';

import type { UploadCropperMode } from './props';

import type { CropendResult, Cropper } from '#/components/cropper/src/typing';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t, $t as t } from '@vben/locales';
import { buildUUID } from '@vben/utils';

import { Avatar, message, Space, Tooltip } from 'ant-design-vue';

import { uploadApi } from '#/api/core/upload';
import { CropperImage } from '#/components/cropper';
import { dataURLtoBlob } from '#/utils/file/base64Conver';

defineOptions({ name: 'CropperModal' });

const props = defineProps({
  circled: { default: false, type: Boolean },
  cropperMode: {
    default: 'crop',
    type: String as PropType<UploadCropperMode>,
  },
  size: { default: 0, type: Number },
  data: { type: Object as PropType<any>, default: () => ({}) },
});

const emit = defineEmits(['uploadSuccess', 'uploadError', 'register']);

const src = ref('');
const fileType = ref('image/base64');
const previewSource = ref('');
const cropper = ref<Cropper>();
let scaleX = 1;
let scaleY = 1;
// 裁剪框占容器短边的比例，留出四周透明边让整图可见
const containCropBoxScale = 0.84;
// contain 模式输出 webp 保留透明边且有损压缩 老浏览器不支持时自动回退 png
const containMaxOutputSize = 1024;
const containOutputQuality = 0.85;

interface ModalProps {
  imageSrc: string;
  type: string;
}

const prefixCls = 'cropper-upload';
const [BasicModal, modalApi] = useVbenModal({
  onConfirm: handleOk,
  onOpenChange(isOpen) {
    // 打开的时候loading CropperImage组件加载完毕关闭loading
    if (isOpen) {
      modalLoading(true);

      const { imageSrc, type } = modalApi.getData() as ModalProps;
      src.value = imageSrc;
      fileType.value = type;
    } else {
      // 关闭时候清空右侧预览
      previewSource.value = '';
      modalLoading(false);
    }
  },
});

function modalLoading(loading: boolean) {
  modalApi.setState({ confirmLoading: loading, loading });
}

function setupContainCropper(cropperInstance: Cropper) {
  const containerData = cropperInstance.getContainerData();
  // canvasData 的 naturalWidth/Height 已含 EXIF 旋转换算，imageData 的是原始值，竖拍 JPEG 会反
  const canvasNatural = cropperInstance.getCanvasData();
  const containerWidth = containerData.width;
  const containerHeight = containerData.height;
  const naturalWidth = canvasNatural.naturalWidth;
  const naturalHeight = canvasNatural.naturalHeight;

  if (
    ![containerWidth, containerHeight, naturalWidth, naturalHeight].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  ) {
    return;
  }

  const cropBoxSize =
    Math.min(containerWidth, containerHeight) * containCropBoxScale;
  const cropBoxData = {
    height: cropBoxSize,
    left: (containerWidth - cropBoxSize) / 2,
    top: (containerHeight - cropBoxSize) / 2,
    width: cropBoxSize,
  };
  const imageRatio = naturalWidth / naturalHeight;
  const cropBoxRatio = cropBoxData.width / cropBoxData.height;
  const canvasData =
    imageRatio >= cropBoxRatio
      ? {
          height: cropBoxData.width / imageRatio,
          width: cropBoxData.width,
        }
      : {
          height: cropBoxData.height,
          width: cropBoxData.height * imageRatio,
        };

  cropperInstance.setCropBoxData(cropBoxData);
  cropperInstance.setCanvasData({
    ...canvasData,
    left: cropBoxData.left + (cropBoxData.width - canvasData.width) / 2,
    top: cropBoxData.top + (cropBoxData.height - canvasData.height) / 2,
  });
}

function scheduleContainCropper(cropperInstance?: Cropper) {
  if (props.cropperMode !== 'contain' || !cropperInstance) {
    return;
  }

  setupContainCropper(cropperInstance);
}

function handleCropend({ imgBase64 }: CropendResult) {
  previewSource.value = imgBase64;
}

function handleReady(cropperInstance: Cropper) {
  cropper.value = cropperInstance;
  scheduleContainCropper(cropperInstance);
  // 画布加载完毕 关闭loading
  modalLoading(false);
}

function handleReadyError() {
  modalLoading(false);
}

function handlerToolbar(event: string, arg?: number) {
  if (event === 'scaleX') {
    scaleX = arg = scaleX === -1 ? 1 : -1;
  }
  if (event === 'scaleY') {
    scaleY = arg = scaleY === -1 ? 1 : -1;
  }
  const cropperInstance = cropper?.value;
  (cropperInstance as any)?.[event]?.(arg);
  if (event === 'reset') {
    scheduleContainCropper(cropperInstance);
  }
}

async function handleOk() {
  if (!previewSource.value) {
    message.warn('未选择图片');
    return;
  }
  const blob = dataURLtoBlob(previewSource.value);
  // 扩展名跟随真实 mime，避免 webp/png 被一律命名为 .jpeg
  const extension = blob.type.split('/')[1] || 'jpeg';
  const file = new File([blob], `cropped-${buildUUID()}.${extension}`, {
    type: blob.type,
  });
  console.log(`裁剪后文件大小: ${blob.size / 1024 / 1024} MB`);
  console.log('裁剪后类型:', blob.type);
  try {
    modalApi.lock(true);
    const res = await uploadApi(file, {
      // TODO
      otherData: props.data,
    });
    message.success($t('component.upload.uploadSuccess'));
    emit('uploadSuccess', { data: res, source: previewSource.value });
    modalApi.close();
  } catch (error: any) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

const shape = computed(() => {
  return props.circled ? 'circle' : 'square';
});
const radius = computed(() => {
  return shape.value === 'circle' ? '50%' : 0;
});
const outputFileType = computed(() => {
  return props.cropperMode === 'contain' ? 'image/webp' : fileType.value;
});
const outputMaxSize = computed(() => {
  return props.cropperMode === 'contain' ? containMaxOutputSize : 0;
});
const outputQuality = computed(() => {
  return props.cropperMode === 'contain' ? containOutputQuality : undefined;
});
</script>
<template>
  <BasicModal
    v-bind="$attrs"
    :confirm-text="t('component.cropper.okText')"
    :fullscreen-button="false"
    :title="t('component.upload.upload')"
    class="w-[800px]"
  >
    <div :class="prefixCls">
      <div :class="`${prefixCls}-left`" class="w-full">
        <div :class="`${prefixCls}-cropper`">
          <CropperImage
            v-if="src"
            :circled="circled"
            :max-output-size="outputMaxSize"
            :quality="outputQuality"
            :src="src"
            :type="outputFileType"
            crossorigin="anonymous"
            height="300px"
            @cropend="handleCropend"
            @ready="handleReady"
            @ready-error="handleReadyError"
          />
        </div>

        <div :class="`${prefixCls}-toolbar`">
          <Space>
            <Tooltip
              :title="t('component.cropper.btn_reset')"
              placement="bottom"
            >
              <a-button
                :disabled="!src"
                size="small"
                type="primary"
                @click="handlerToolbar('reset')"
              >
                <template #icon>
                  <div class="flex items-center justify-center">
                    <span class="icon-[ant-design--reload-outlined]"></span>
                  </div>
                </template>
              </a-button>
            </Tooltip>
            <Tooltip
              :title="t('component.cropper.btn_rotate_left')"
              placement="bottom"
            >
              <a-button
                :disabled="!src"
                size="small"
                type="primary"
                @click="handlerToolbar('rotate', -45)"
              >
                <template #icon>
                  <div class="flex items-center justify-center">
                    <span
                      class="icon-[ant-design--rotate-left-outlined]"
                    ></span>
                  </div>
                </template>
              </a-button>
            </Tooltip>
            <Tooltip
              :title="t('component.cropper.btn_rotate_right')"
              placement="bottom"
            >
              <a-button
                :disabled="!src"
                pre-icon="ant-design:rotate-right-outlined"
                size="small"
                type="primary"
                @click="handlerToolbar('rotate', 45)"
              >
                <template #icon>
                  <div class="flex items-center justify-center">
                    <span
                      class="icon-[ant-design--rotate-right-outlined]"
                    ></span>
                  </div>
                </template>
              </a-button>
            </Tooltip>
            <Tooltip
              :title="t('component.cropper.btn_scale_x')"
              placement="bottom"
            >
              <a-button
                :disabled="!src"
                size="small"
                type="primary"
                @click="handlerToolbar('scaleX')"
              >
                <template #icon>
                  <div class="flex items-center justify-center">
                    <span class="icon-[vaadin--arrows-long-h]"></span>
                  </div>
                </template>
              </a-button>
            </Tooltip>
            <Tooltip
              :title="t('component.cropper.btn_scale_y')"
              placement="bottom"
            >
              <a-button
                :disabled="!src"
                size="small"
                type="primary"
                @click="handlerToolbar('scaleY')"
              >
                <template #icon>
                  <div class="flex items-center justify-center">
                    <span class="icon-[vaadin--arrows-long-v]"></span>
                  </div>
                </template>
              </a-button>
            </Tooltip>
            <Tooltip
              :title="t('component.cropper.btn_zoom_in')"
              placement="bottom"
            >
              <a-button
                :disabled="!src"
                size="small"
                type="primary"
                @click="handlerToolbar('zoom', 0.1)"
              >
                <template #icon>
                  <div class="flex items-center justify-center">
                    <span class="icon-[ant-design--zoom-in-outlined]"></span>
                  </div>
                </template>
              </a-button>
            </Tooltip>
            <Tooltip
              :title="t('component.cropper.btn_zoom_out')"
              placement="bottom"
            >
              <a-button
                :disabled="!src"
                size="small"
                type="primary"
                @click="handlerToolbar('zoom', -0.1)"
              >
                <template #icon>
                  <div class="flex items-center justify-center">
                    <span class="icon-[ant-design--zoom-out-outlined]"></span>
                  </div>
                </template>
              </a-button>
            </Tooltip>
          </Space>
        </div>
      </div>
      <div :class="`${prefixCls}-right`">
        <div :class="`${prefixCls}-preview`">
          <img
            v-if="previewSource"
            :alt="t('component.cropper.preview')"
            :src="previewSource"
          />
        </div>
        <template v-if="previewSource">
          <div :class="`${prefixCls}-group`">
            <Avatar :shape="shape" :src="previewSource" size="large" />
            <Avatar :shape="shape" :size="48" :src="previewSource" />
            <Avatar :shape="shape" :size="64" :src="previewSource" />
            <Avatar :shape="shape" :size="80" :src="previewSource" />
          </div>
        </template>
      </div>
    </div>
  </BasicModal>
</template>

<style scoped lang="scss">
.cropper-upload {
  display: flex;

  &-left,
  &-right {
    height: 340px;
  }

  &-left {
    width: 55%;
  }

  &-right {
    width: 45%;
  }

  &-cropper {
    height: 300px;
    background: #eee;
    background-image:
      linear-gradient(
        45deg,
        rgb(0 0 0 / 25%) 25%,
        transparent 0,
        transparent 75%,
        rgb(0 0 0 / 25%) 0
      ),
      linear-gradient(
        45deg,
        rgb(0 0 0 / 25%) 25%,
        transparent 0,
        transparent 75%,
        rgb(0 0 0 / 25%) 0
      );
    background-position:
      0 0,
      12px 12px;
    background-size: 24px 24px;
  }

  &-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 10px;
  }

  &-preview {
    width: 220px;
    height: 220px;
    margin: 0 auto;
    overflow: hidden;
    border: 1px solid #eee;
    border-radius: v-bind(radius);

    img {
      width: 100%;
      height: 100%;
    }
  }

  &-group {
    display: flex;
    align-items: center;
    justify-content: space-around;
    padding-top: 8px;
    margin-top: 8px;
    border-top: 1px solid #eee;
  }
}

:deep(.ant-avatar-square) {
  border-radius: 0;
}
</style>
