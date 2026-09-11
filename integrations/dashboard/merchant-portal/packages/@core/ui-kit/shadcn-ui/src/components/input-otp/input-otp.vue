<script setup lang="ts">
// import { EyeOff } from '@vben-core/icons';

import { Input as VbenInput } from '../../ui/input';

/**
 * 非通用组件 直接按业务来写
 */
const props = defineProps({
  label: {
    default: '一次性密码',
    type: String,
  },
  otp: {
    default: '',
    type: String,
  },
  placeholder: {
    default: '一次性密码',
    type: String,
  },
  subTitle: {
    default: '',
    type: String,
  },
  title: {
    default: '',
    type: String,
  },
  username: {
    default: '',
    type: String,
  },
});

defineEmits<{ otpClick: [] }>();

const modelValue = defineModel({ default: '', type: String });
</script>

<template>
  <!-- 一次性密码 -->
  <div class="w-full">
    <div class="text-foreground mb-2 text-xl">
      <slot name="title">
        {{ title }}
      </slot>
    </div>
    <div class="text-muted-foreground mb-2">
      <slot name="subTitle">
        <div>
          {{ subTitle }}
          <!-- <span class="font-bold">{{ username }}</span> -->
        </div>
      </slot>
    </div>
    <div class="flex-center">
      <img
        v-if="props.otp"
        :src="props.otp"
        alt="qrcode"
        class="pointer-events-none mb-2 w-40"
      />
    </div>
    <div class="flex-1">
      <VbenInput
        v-model="modelValue"
        :class="$attrs.class ?? {}"
        :label="label"
        :placeholder="placeholder"
        name="otpCode"
        required
        type="text"
        autocomplete="false"
      />
    </div>
  </div>
</template>
