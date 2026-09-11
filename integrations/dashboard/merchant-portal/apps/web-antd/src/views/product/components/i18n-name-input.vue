<script setup lang="ts">
import { computed, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { UpOutlined } from '@ant-design/icons-vue';
import { Input, Skeleton } from 'ant-design-vue';

import { getDictOptions } from '#/utils/dict';

const props = defineProps<{
  value?: Record<string, string>;
}>();

const emit = defineEmits<{
  'update:value': [Record<string, string>];
}>();

const expanded = ref(false);

const localeOptions = computed(() =>
  getDictOptions(DictEnum.product_name_locale),
);

const loading = computed(() => localeOptions.value.length === 0);

const filledCount = computed(
  () => Object.values(props.value ?? {}).filter(Boolean).length,
);

function handleInput(language: string, inputValue: string) {
  const current = { ...props.value };

  if (inputValue) {
    current[language] = inputValue;
  } else {
    Reflect.deleteProperty(current, language);
  }

  emit('update:value', current);
}
</script>

<template>
  <div class="w-full rounded-md border border-solid border-gray-200">
    <div
      class="flex cursor-pointer items-center justify-between px-4 py-3"
      @click="expanded = !expanded"
    >
      <span class="text-sm text-gray-500">
        {{ $t('product.localizedNamesTip') }}
        <span v-if="filledCount > 0">({{ filledCount }})</span>
      </span>
      <UpOutlined
        class="text-xs text-gray-400 transition-transform duration-300"
        :class="{ 'rotate-180': !expanded }"
      />
    </div>
    <div
      class="grid transition-all duration-300"
      :class="expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'"
    >
      <div class="overflow-hidden">
        <div class="flex flex-col gap-3 px-4 pb-4">
          <template v-if="loading">
            <Skeleton
              active
              :title="false"
              :paragraph="{ rows: 3, width: '100%' }"
            />
          </template>
          <template v-else>
            <div
              v-for="option in localeOptions"
              :key="String(option.value)"
              class="mt-2 flex items-center gap-3"
            >
              <span class="w-20 shrink-0 text-right text-sm">
                {{ option.label }}
              </span>
              <Input
                :value="value?.[String(option.value)] ?? ''"
                :placeholder="option.label"
                @input="
                  (e: Event) =>
                    handleInput(
                      String(option.value),
                      (e.target as HTMLInputElement).value,
                    )
                "
              />
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
