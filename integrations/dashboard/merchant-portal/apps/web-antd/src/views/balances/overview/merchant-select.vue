<script setup lang="ts">
import { computed, ref } from 'vue';

import { IconifyIcon } from '@vben/icons';
import { $t } from '@vben/locales';

import { Checkbox, FormItemRest } from 'ant-design-vue';

interface MerchantOption {
  label: string;
  value: string;
}

const props = withDefaults(
  defineProps<{
    options?: MerchantOption[];
    placeholder?: string;
  }>(),
  {
    options: () => [],
    placeholder: () => $t('balance.merchantSelect.placeholder'),
  },
);

const modelValue = defineModel<string[]>({ default: () => [] });

const keyword = ref('');

const filteredOptions = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return props.options;
  return props.options.filter(
    (item) =>
      item.label.toLowerCase().includes(kw) ||
      item.value.toLowerCase().includes(kw),
  );
});

const selectedCount = computed(() => modelValue.value.length);
const totalCount = computed(() => props.options.length);

const checkAll = computed(
  () => totalCount.value > 0 && selectedCount.value === totalCount.value,
);
const indeterminate = computed(
  () => selectedCount.value > 0 && selectedCount.value < totalCount.value,
);

function toggleAll() {
  modelValue.value = checkAll.value
    ? []
    : props.options.map((item) => item.value);
}

function isChecked(value: string) {
  return modelValue.value.includes(value);
}

function toggleItem(value: string) {
  modelValue.value = isChecked(value)
    ? modelValue.value.filter((item) => item !== value)
    : [...modelValue.value, value];
}

function clearAll() {
  modelValue.value = [];
}

function clearKeyword() {
  keyword.value = '';
}
</script>

<template>
  <FormItemRest>
    <div
      id="billing-merchant-select"
      class="border-border overflow-hidden rounded-lg border"
    >
      <!-- 搜索框 -->
      <div class="border-border flex items-center gap-2 border-b px-3 py-2.5">
        <IconifyIcon
          icon="lucide:search"
          class="text-muted-foreground size-4 shrink-0"
        />
        <input
          v-model="keyword"
          :placeholder="placeholder"
          class="text-foreground placeholder:text-muted-foreground w-full border-none bg-transparent text-sm outline-none"
        />
        <IconifyIcon
          v-if="keyword"
          icon="lucide:x"
          class="text-muted-foreground hover:text-foreground size-4 shrink-0 cursor-pointer"
          @click="clearKeyword"
        />
      </div>

      <!-- 全选 -->
      <div
        class="border-border hover:bg-accent flex cursor-pointer items-center justify-between border-b px-3 py-2.5"
        @click="toggleAll"
      >
        <div class="flex items-center gap-2">
          <Checkbox
            :checked="checkAll"
            :indeterminate="indeterminate"
            class="pointer-events-none"
          />
          <span class="text-foreground font-medium">
            {{ $t('balance.merchantSelect.checkAll') }}
          </span>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-muted-foreground text-sm">
            {{
              $t('balance.merchantSelect.selectedCount', {
                selected: selectedCount,
                total: totalCount,
              })
            }}
          </span>
          <IconifyIcon
            v-if="selectedCount > 0"
            icon="lucide:x"
            class="text-muted-foreground hover:text-foreground size-4 shrink-0 cursor-pointer"
            @click.stop="clearAll"
          />
        </div>
      </div>

      <!-- 列表 -->
      <div class="max-h-64 overflow-y-auto">
        <div
          v-for="item in filteredOptions"
          :key="item.value"
          class="border-border/60 hover:bg-accent flex cursor-pointer items-center justify-between border-b px-3 py-2.5 last:border-b-0"
          @click="toggleItem(item.value)"
        >
          <div class="flex items-center gap-2">
            <Checkbox
              :checked="isChecked(item.value)"
              class="pointer-events-none"
            />
            <span class="text-foreground">{{ item.label }}</span>
          </div>
          <span class="text-muted-foreground font-mono text-[13px] text-sm">
            {{ item.value }}
          </span>
        </div>

        <div
          v-if="filteredOptions.length === 0"
          class="text-muted-foreground px-3 py-6 text-center text-sm"
        >
          {{ $t('balance.merchantSelect.empty') }}
        </div>
      </div>

      <!-- 底部提示 -->
      <div
        class="text-muted-foreground border-border bg-muted/30 border-t px-3 py-2 text-sm"
      >
        {{ $t('balance.merchantSelect.tip') }}
      </div>
    </div>
  </FormItemRest>
</template>

<style>
.ant-form-item.ant-form-item-has-error #billing-merchant-select {
  border-color: hsl(var(--destructive));
}
</style>
