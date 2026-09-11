<script setup lang="ts">
import { cn } from '@vben/utils';

import { CopyOutlined } from '@ant-design/icons-vue';

defineOptions({
  name: 'LineCopy',
});

const props = defineProps<Props>();

const emit = defineEmits<Emits>();

interface Props {
  text: string;
}

interface Emits {
  copy: [text: string];
}

function handleCopy() {
  emit('copy', props.text);
}
</script>

<template>
  <div
    :class="
      cn(
        'flex items-center',
        'w-fit rounded-[6px] border',
        'hover:border-primary-400 hover:shadow-md',
      )
    "
    @click.stop=""
  >
    <div
      :class="cn('px-2 py-1', 'rounded-l-[6px] text-[12px]', 'font-mono')"
      :style="{
        background: 'rgb(247, 250, 252)',
        color: 'rgb(60, 66, 87)',
      }"
    >
      {{ text }}
    </div>
    <CopyOutlined
      :class="cn('border-l px-2 py-[6px]', 'cursor-pointer')"
      @click.stop="handleCopy"
    />
  </div>
</template>
