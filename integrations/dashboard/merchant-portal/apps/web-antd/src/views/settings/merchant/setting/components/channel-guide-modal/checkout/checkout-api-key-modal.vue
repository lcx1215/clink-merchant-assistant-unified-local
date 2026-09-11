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
          {{ $t('guide.checkoutApiKey.description') }}
        </p>

        <div class="rounded-lg bg-gray-50 p-4">
          <p class="mb-2 font-medium text-[#1F2433]">
            {{ $t('guide.checkoutApiKey.roleRequirement') }}
          </p>
          <ul class="list-disc pl-5 text-[#606266]">
            <li>{{ $t('guide.checkoutApiKey.roles.admin') }}</li>
            <li>{{ $t('guide.checkoutApiKey.roles.developer') }}</li>
            <li>{{ $t('guide.checkoutApiKey.roles.custom') }}</li>
          </ul>
        </div>

        <div class="rounded-md bg-blue-50 p-3 text-xs text-blue-700">
          <span class="font-bold">Note:</span>
          {{ $t('guide.checkoutApiKey.note') }}
        </div>

        <div>
          <ol class="list-decimal space-y-2 pl-5 text-[#606266]">
            <li>{{ $t('guide.checkoutApiKey.steps.1') }}</li>
            <li>{{ $t('guide.checkoutApiKey.steps.2') }}</li>
          </ol>
        </div>

        <div>
          <p class="mb-2 font-medium text-[#1F2433]">
            {{ $t('guide.checkoutApiKey.actionsIntro') }}
          </p>
          <ul class="list-disc pl-5 text-[#606266]">
            <li>{{ $t('guide.checkoutApiKey.actions.view') }}</li>
            <li>{{ $t('guide.checkoutApiKey.actions.create') }}</li>
            <li>{{ $t('guide.checkoutApiKey.actions.edit') }}</li>
          </ul>
        </div>
      </section>
    </div>
  </Modal>
</template>
