<script setup lang="ts">
import type { TooltipPlacement } from 'ant-design-vue/es/tooltip';

import { computed } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { DownOutlined } from '@ant-design/icons-vue';
import { Popover } from 'ant-design-vue';

interface Props {
  fieldName: string;
  placement?: TooltipPlacement;
  /**
   * 该字段在什么情况才会展示
   */
  showCondition?: () => boolean;
  /**
   * 自定义转换器
   * @param value v
   */
  formatter?: (value: any) => string;
}

const props = withDefaults(defineProps<Props>(), {
  placement: 'bottomLeft',
  showCondition: () => false,
  formatter: (v: any) => v,
});

const emit = defineEmits<{ hide: []; submit: [] }>();

const value = defineModel<any>('value', { required: false });

const title = computed(() => $t('component.filter.title', [props.fieldName]));

function handleOpenChange(open: boolean) {
  if (!open) {
    emit('hide');
  }
}

const show = computed(() => props.showCondition());
</script>

<template>
  <Popover
    :placement="placement"
    :title="title"
    trigger="click"
    @open-change="handleOpenChange"
  >
    <div
      :class="
        cn(
          'box-border flex items-center justify-between gap-1',
          'rounded-l-full rounded-r-full',
          'px-3 py-[1px] text-[14px] transition-all',
          'border border-[#D8DEE4]',
          'bg-white hover:cursor-pointer hover:bg-[#F5F6F8]',
          { 'border-solid': show },
          { 'border-dashed': !show },
        )
      "
    >
      <span
        :class="{ 'text-[#34303D]': show, 'text-[#596171]': !show }"
        class="icon-[gridicons--add-outline]"
      ></span>
      <span :class="{ 'text-[#34303D]': show, 'text-[#596171]': !show }">
        {{ fieldName }}
      </span>
      <span v-if="show" class="ml-1 mr-1">|</span>
      <span v-if="show" class="text-primary">
        <!-- 使用computed 如果使用字典会存在加载不出来的情况 因为初始化时 字典为空 -->
        {{ formatter(value) }}
        <DownOutlined class="size-[10px] text-[#34303D]" />
      </span>
    </div>
    <template #content>
      <div class="flex flex-col gap-2">
        <slot name="default"></slot>
        <a-button block size="middle" type="primary" @click="$emit('submit')">
          {{ $t('pages.common.search') }}
        </a-button>
      </div>
    </template>
  </Popover>
</template>
