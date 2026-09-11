<script setup lang="ts">
import TaxSettingsMock from '#/views/system/tax-config/tax-settings-mock.vue';

const props = defineProps<{ merchantId: string }>();
</script>

<template>
  <TaxSettingsMock :merchant-id="props.merchantId" api-scope="system" />
</template>
