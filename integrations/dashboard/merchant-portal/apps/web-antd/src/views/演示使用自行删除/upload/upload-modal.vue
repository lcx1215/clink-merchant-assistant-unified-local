<script setup lang="ts">
import { ref } from 'vue';

import { ImageUploadCropper } from '#/components/upload-cropper';

const value = ref('');
</script>

<template>
  <div class="p-4">
    <ImageUploadCropper
      v-model:value="value"
      :data="{ UploadType: 'product_image' }"
    />
    {{ value }}
  </div>
</template>
