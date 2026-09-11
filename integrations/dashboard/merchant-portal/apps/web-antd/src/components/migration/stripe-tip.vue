<script setup lang="ts">
import { $t } from '@vben/locales';

import { QuestionCircleOutlined } from '@ant-design/icons-vue';
import { Tooltip } from 'ant-design-vue';
</script>

<template>
  <span class="ml-1">
    <Tooltip :title="$t('component.migrationStripe')">
      <QuestionCircleOutlined class="text-purple-700" />
    </Tooltip>
  </span>
</template>
