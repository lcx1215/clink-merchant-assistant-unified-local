<script setup lang="ts">
import { Button, Modal } from 'ant-design-vue';

import { $t } from '#/locales';

defineProps<{ name: string; open: boolean; price: string }>();
const emit = defineEmits<{ close: []; go: [] }>();
</script>

<template>
  <Modal
    :open="open"
    :title="$t('getting-started.tasks.product.sampleModal.title')"
    :footer="null"
    centered
    @cancel="emit('close')"
  >
    <div class="py-1">
      <!-- 副标题：与原型一致，说明产品已在 Products 页备好 -->
      <p class="text-muted-foreground mb-3.5 text-sm leading-relaxed">
        {{ $t('getting-started.tasks.product.sampleModal.sub') }}
      </p>

      <!-- 产品信息卡（原型 .product-created-card；按需省略产品图片） -->
      <div class="border-border bg-muted/30 rounded-[10px] border">
        <div class="grid gap-2 px-3.5 py-3">
          <div class="flex items-start justify-between gap-3.5 text-sm">
            <span class="text-muted-foreground whitespace-nowrap">
              {{ $t('getting-started.tasks.product.sampleModal.nameLabel') }}
            </span>
            <span class="text-foreground text-right font-bold">{{ name }}</span>
          </div>
          <div class="flex items-start justify-between gap-3.5 text-sm">
            <span class="text-muted-foreground whitespace-nowrap">
              {{ $t('getting-started.tasks.product.sampleModal.priceLabel') }}
            </span>
            <span class="text-foreground text-right text-lg font-bold">
              {{ price }}
            </span>
          </div>
        </div>
      </div>

      <!-- 操作区：原型仅一个主按钮「前往 Products 查看」；关闭走弹窗右上角 × -->
      <div class="flex justify-end pt-4">
        <Button type="primary" @click="emit('go')">
          {{ $t('getting-started.tasks.product.sampleModal.go') }}
        </Button>
      </div>
    </div>
  </Modal>
</template>
