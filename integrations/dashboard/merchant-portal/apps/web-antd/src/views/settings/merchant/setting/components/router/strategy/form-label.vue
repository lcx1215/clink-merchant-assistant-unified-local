<script setup lang="ts">
interface Props {
  label: string;
  conditionField: string;
}

withDefaults(defineProps<Props>(), {});

const emit = defineEmits<{ deleteCondition: [conditionField: string] }>();
</script>

<template>
  <div class="flex flex-1 items-center justify-between">
    <span class="ant-form-item-required">
      {{ label }}
    </span>

    <a-button
      size="small"
      danger
      type="link"
      @click="emit('deleteCondition', conditionField)"
    >
      {{ $t('merchant.strategy.form.removeCondition') }}
    </a-button>
  </div>
</template>
