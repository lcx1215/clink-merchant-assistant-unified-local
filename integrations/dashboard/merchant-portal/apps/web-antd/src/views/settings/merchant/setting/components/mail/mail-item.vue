<script setup lang="ts">
import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { cn } from '@vben/utils';

import { Switch } from 'ant-design-vue';
import { isFunction } from 'lodash-es';

interface Props {
  title: string;
  subTitle?: string;
  borderBottom?: boolean;
  changeEvent?: (checked: boolean) => Promise<void>;
  disabled?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  subTitle: '',
  borderBottom: true,
  changeEvent: undefined,
});

const enable = defineModel<boolean>('enable');
const loading = ref(false);
async function handleCheckChange(checkValue: any) {
  const lastChecked = enable.value;
  try {
    loading.value = true;
    if (isFunction(props.changeEvent)) {
      await props.changeEvent(checkValue);
    }
  } catch (error) {
    console.error(error);
    enable.value = lastChecked;
  } finally {
    loading.value = false;
  }
}

const { hasAccessByCodes } = useAccess();
const switchDisabled = computed(() => {
  return (
    !hasAccessByCodes(['platform:mail_notification:update']) || props.disabled
  );
});
</script>

<template>
  <div
    :class="
      cn(
        'flex items-center justify-between gap-4',
        {
          'border-b': borderBottom,
        },
        'p-2 hover:rounded-[6px] hover:bg-[#e5e5e5]',
        'min-h-[50px]',
        { 'cursor-not-allowed text-black/30': disabled },
      )
    "
  >
    <div :class="cn('flex flex-col')">
      <span class="font-bold">{{ title }}</span>
      <span v-if="subTitle" class="text-[14px] text-black/60">
        {{ subTitle }}
      </span>
    </div>

    <Switch
      :disabled="switchDisabled"
      v-model:checked="enable"
      :loading="loading"
      @change="handleCheckChange"
    />
  </div>
</template>
