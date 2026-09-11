<script setup lang="ts">
import { $t } from '@vben/locales';

import { Tag } from 'ant-design-vue';
</script>

<template>
  <Tag class="ml-2" color="purple">
    {{ $t('component.migrationStripe') }}
  </Tag>
</template>
