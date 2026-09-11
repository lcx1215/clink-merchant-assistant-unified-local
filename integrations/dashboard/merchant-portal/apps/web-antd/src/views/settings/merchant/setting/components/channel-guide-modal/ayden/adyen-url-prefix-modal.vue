<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

const [Modal] = useVbenModal({
  title: 'Adyen',
  footer: false,
  fullscreenButton: false,
});
</script>

<template>
  <Modal class="w-[800px]">
    <div class="text-foreground space-y-6 text-sm leading-6">
      <section class="space-y-4">
        <p class="text-[#606266]">
          {{ $t('guide.adyenUrlPrefix.description') }}
        </p>

        <div>
          <ol class="list-decimal space-y-2 pl-5 text-[#606266]">
            <li>{{ $t('guide.adyenUrlPrefix.steps.1') }}</li>
            <li>{{ $t('guide.adyenUrlPrefix.steps.2') }}</li>
          </ol>
        </div>
      </section>
    </div>
  </Modal>
</template>
