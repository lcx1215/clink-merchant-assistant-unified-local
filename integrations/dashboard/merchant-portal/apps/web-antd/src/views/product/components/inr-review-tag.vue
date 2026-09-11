<script setup lang="ts">
import { $t } from '@vben/locales';

import { Tag, Tooltip } from 'ant-design-vue';

interface Props {
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
}

defineProps<Props>();
</script>

<template>
  <Tooltip placement="top" :title="$t('product.review.tooltip')">
    <div>
      <Tag v-if="status === 'PENDING'" color="blue">
        {{ $t('product.review.pending') }}
      </Tag>
      <Tag v-if="status === 'APPROVED'" color="success">
        {{ $t('product.review.approved') }}
      </Tag>
      <Tag v-if="status === 'REJECTED'" color="error">
        {{ $t('product.review.rejected') }}
      </Tag>
    </div>
  </Tooltip>
</template>
