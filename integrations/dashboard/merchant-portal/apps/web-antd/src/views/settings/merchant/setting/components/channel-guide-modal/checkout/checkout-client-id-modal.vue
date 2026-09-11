<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

const [Modal] = useVbenModal({
  title: 'Checkout.com',
  footer: false,
});
</script>

<template>
  <Modal class="w-[800px]">
    <div class="text-foreground space-y-6 text-sm leading-6">
      <section class="space-y-4">
        <p class="text-[#606266]">
          {{ $t('guide.checkoutClientId.description') }}
        </p>

        <div class="rounded-lg bg-gray-50 p-4">
          <p class="mb-2 font-medium text-[#1F2433]">
            {{ $t('guide.checkoutClientId.roleRequirement') }}
          </p>
        </div>

        <div>
          <p class="mb-2 font-medium text-[#1F2433]">
            {{ $t('guide.checkoutClientId.stepsIntro') }}
          </p>
          <ol class="list-decimal space-y-2 pl-5 text-[#606266]">
            <li>{{ $t('guide.checkoutClientId.steps.1') }}</li>
            <li>{{ $t('guide.checkoutClientId.steps.2') }}</li>
            <li>{{ $t('guide.checkoutClientId.steps.3') }}</li>
          </ol>
        </div>

        <div class="rounded-md bg-blue-50 p-3 text-xs text-blue-700">
          <span class="font-bold">Information:</span>
          {{ $t('guide.checkoutClientId.note') }}
        </div>
      </section>
    </div>
  </Modal>
</template>
