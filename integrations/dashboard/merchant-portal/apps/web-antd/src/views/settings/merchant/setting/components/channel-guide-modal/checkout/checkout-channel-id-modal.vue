<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

const [Modal] = useVbenModal({
  title: 'Checkout',
  footer: false,
  fullscreenButton: false,
});
</script>

<template>
  <Modal class="w-[800px]">
    <div class="text-foreground space-y-6 text-sm leading-6">
      <section class="space-y-4">
        <p class="text-[#606266]">
          {{ $t('guide.checkoutChannelId.description') }}
        </p>

        <div>
          <ol class="list-decimal space-y-2 pl-5 text-[#606266]">
            <li>{{ $t('guide.checkoutChannelId.steps.1') }}</li>
            <li>{{ $t('guide.checkoutChannelId.steps.2') }}</li>
            <li>{{ $t('guide.checkoutChannelId.steps.3') }}</li>
          </ol>
        </div>
      </section>
    </div>
  </Modal>
</template>
