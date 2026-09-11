<script lang="ts" setup>
import type { CSSProperties, PropType } from 'vue';

import { computed, onMounted, onUnmounted, ref, unref, useAttrs } from 'vue';

import { useDebounceFn } from '@vueuse/core';
import Cropper from 'cropperjs';

import 'cropperjs/dist/cropper.css';

type Options = Cropper.Options;

defineOptions({ name: 'CropperImage' });

const props = defineProps({
  alt: { default: '', type: String },
  circled: { default: false, type: Boolean },
  crossorigin: {
    default: undefined,
    type: String as PropType<'' | 'anonymous' | 'use-credentials' | undefined>,
  },
  height: { default: '360px', type: [String, Number] },
  imageStyle: { default: () => ({}), type: Object as PropType<CSSProperties> },
  // 输出canvas的最大边长 0表示不限制(按裁剪区原始像素)
  maxOutputSize: { default: 0, type: Number },
  options: { default: () => ({}), type: Object as PropType<Options> },
  // 有损格式(webp/jpeg)的导出质量 0~1 undefined时走浏览器默认 png忽略此值
  quality: { default: undefined, type: Number },
  realTimePreview: { default: true, type: Boolean },
  src: { required: true, type: String },
  type: { default: 'image/base64', type: String },
});

const emit = defineEmits(['cropend', 'ready', 'cropendError', 'readyError']);

const defaultOptions: Options = {
  aspectRatio: 1,
  autoCrop: true,
  background: true,
  center: true,
  // 需要设置为false 否则会自动拼接timestamp 导致私有桶sign错误
  // 需要配合img crossorigin='anonymous'使用(默认已经做了处理)
  checkCrossOrigin: false,
  checkOrientation: true,
  cropBoxMovable: true,
  cropBoxResizable: true,
  guides: true,
  highlight: true,
  modal: true,
  movable: true,
  responsive: true,
  restore: true,
  rotatable: true,
  scalable: true,
  toggleDragModeOnDblclick: true,
  zoomable: true,
  zoomOnTouch: true,
  zoomOnWheel: true,
};

const attrs = useAttrs();

type ElRef<T extends HTMLElement = HTMLDivElement> = null | T;
const imgElRef = ref<ElRef<HTMLImageElement>>();
const cropper = ref<Cropper | null>();
const isReady = ref(false);

const prefixCls = 'cropper-image';
const debounceRealTimeCroppered = useDebounceFn(realTimeCroppered, 80);

const getImageStyle = computed((): CSSProperties => {
  return {
    height: props.height,
    maxWidth: '100%',
    ...props.imageStyle,
  };
});

const getClass = computed(() => {
  return [
    prefixCls,
    attrs.class,
    {
      [`${prefixCls}--circled`]: props.circled,
    },
  ];
});

const getWrapperStyle = computed((): CSSProperties => {
  return { height: `${`${props.height}`.replace(/px/, '')}px` };
});

onMounted(init);

onUnmounted(() => {
  cropper.value?.destroy();
});

async function init() {
  const imgEl = unref(imgElRef);
  if (!imgEl) {
    return;
  }
  // 判断是否为正常访问的图片
  try {
    const resp = await fetch(props.src);
    if (resp.status !== 200) {
      emit('readyError');
    }
  } catch {
    emit('readyError');
  }
  cropper.value = new Cropper(imgEl, {
    ...defaultOptions,
    crop() {
      debounceRealTimeCroppered();
    },
    cropmove() {
      debounceRealTimeCroppered();
    },
    ready: () => {
      isReady.value = true;
      emit('ready', cropper.value);
      realTimeCroppered();
    },
    zoom() {
      debounceRealTimeCroppered();
    },
    ...props.options,
  });
}

// Real-time display preview
function realTimeCroppered() {
  props.realTimePreview && croppered();
}

// 输出尺寸上限选项 仅当裁剪区超过上限时按比例缩小 小图不动
function getCroppedCanvasOptions(): Cropper.GetCroppedCanvasOptions {
  if (props.maxOutputSize <= 0) {
    return {};
  }
  return {
    maxHeight: props.maxOutputSize,
    maxWidth: props.maxOutputSize,
  };
}

// event: return base64 and width and height information after cropping
function croppered() {
  if (!cropper.value) {
    return;
  }
  const imgInfo = cropper.value.getData();
  const canvas = props.circled
    ? getRoundedCanvas()
    : cropper.value.getCroppedCanvas(getCroppedCanvasOptions());
  canvas.toBlob(
    (blob) => {
      if (!blob) {
        return;
      }
      console.log('当前文件type:', props.type);
      const fileReader: FileReader = new FileReader();
      fileReader.readAsDataURL(blob);
      fileReader.onloadend = (e) => {
        emit('cropend', {
          imgBase64: e.target?.result ?? '',
          imgInfo,
        });
      };
      // eslint-disable-next-line unicorn/prefer-add-event-listener
      fileReader.onerror = () => {
        emit('cropendError');
      };
      // 改为image/jpeg能解决图片裁剪后尺寸变大 但是无法透明
      // webp 不支持时浏览器静默回退 png 此时质量参数被忽略
    },
    props.type,
    props.quality,
  );
}

// Get a circular picture canvas
function getRoundedCanvas() {
  const sourceCanvas = cropper.value!.getCroppedCanvas();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  canvas.width = width;
  canvas.height = height;
  context.imageSmoothingEnabled = true;
  context.drawImage(sourceCanvas, 0, 0, width, height);
  context.globalCompositeOperation = 'destination-in';
  context.beginPath();
  context.arc(
    width / 2,
    height / 2,
    Math.min(width, height) / 2,
    0,
    2 * Math.PI,
    true,
  );
  context.fill();
  return canvas;
}
</script>
<template>
  <div :class="getClass" :style="getWrapperStyle">
    <img
      v-show="isReady"
      ref="imgElRef"
      :alt="alt"
      :crossorigin="crossorigin"
      :src="src"
      :style="getImageStyle"
    />
  </div>
</template>
<style lang="scss">
.cropper-image {
  &--circled {
    .cropper-view-box,
    .cropper-face {
      border-radius: 50%;
    }
  }
}
</style>
