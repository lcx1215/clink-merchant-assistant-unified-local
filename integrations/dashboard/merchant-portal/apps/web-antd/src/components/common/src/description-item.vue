<script setup lang="ts">
defineOptions({
  name: 'DescriptionItem',
  inheritAttrs: false,
});

defineProps<{
  label: string;
  value?: null | number | string | undefined;
}>();
</script>

<template>
  <div class="description-container flex flex-col gap-[10px]">
    <span class="description-label">
      {{ label }}
    </span>
    <span class="description-content">
      {{ value }}
      <slot name="content"></slot>
    </span>
  </div>
</template>

<style lang="scss" scoped>
.description {
  &-label {
    font-size: 14px;
    font-weight: 400;
    line-height: 20px;
    color: #838999;
  }

  &-content {
    padding-bottom: 20px;
    font-size: 14px;

    /* font-weight: 500; */
    line-height: 20px;
    color: #30343d;
    word-break: break-all;
  }

  &-container {
    margin: 20px 20px 0;
    border-bottom: 1px solid #eceef1;
  }
}
</style>
