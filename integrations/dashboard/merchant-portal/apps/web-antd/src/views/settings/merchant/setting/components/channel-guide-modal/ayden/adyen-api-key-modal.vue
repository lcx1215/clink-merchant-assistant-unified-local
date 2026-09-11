<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import adyenApiKeyImg from './img/ayden-api-key.png';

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
        <h3 class="text-lg font-semibold text-[#1F2433]">
          {{ $t('guide.adyen.title') }}
        </h3>
        <p class="text-[#606266]">{{ $t('guide.adyen.description') }}</p>

        <div class="rounded-lg bg-gray-50 p-4">
          <p class="mb-2 font-medium text-[#1F2433]">
            {{ $t('guide.adyen.roleRequirement') }}
          </p>
          <ul class="list-disc pl-5 text-[#606266]">
            <li>{{ $t('guide.adyen.roles.merchantAdmin') }}</li>
            <li>{{ $t('guide.adyen.roles.manageCredentials') }}</li>
          </ul>
        </div>

        <div>
          <p class="mb-2 font-medium text-[#1F2433]">
            {{ $t('guide.adyen.stepsIntro') }}
          </p>
          <ol class="list-decimal space-y-2 pl-5 text-[#606266]">
            <li>{{ $t('guide.adyen.steps.1') }}</li>
            <li>{{ $t('guide.adyen.steps.2') }}</li>
            <li>{{ $t('guide.adyen.steps.3') }}</li>
            <li>{{ $t('guide.adyen.steps.4') }}</li>
            <li>{{ $t('guide.adyen.steps.5') }}</li>
            <li>{{ $t('guide.adyen.steps.6') }}</li>
          </ol>
        </div>

        <div class="rounded-md bg-blue-50 p-3 text-xs text-blue-700">
          {{ $t('guide.adyen.note') }}
        </div>

        <div class="mt-6">
          <img
            :src="adyenApiKeyImg"
            alt="Adyen API Key Guide"
            class="border-border w-full rounded-lg border shadow-sm"
          />
        </div>
      </section>
    </div>
  </Modal>
</template>
