<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import airwallexApiKeyImg from './img/airwallex-api-key.jpeg';

const [Modal] = useVbenModal({
  title: 'Airwallex',
  footer: false,
  fullscreenButton: false,
});
</script>

<template>
  <Modal class="w-[800px]">
    <div class="text-foreground space-y-6 text-sm leading-6">
      <section class="space-y-4">
        <p class="text-[#606266]">
          {{ $t('guide.airwallexApiKey.description') }}
        </p>

        <div>
          <ol class="list-decimal space-y-2 pl-5 text-[#606266]">
            <li>{{ $t('guide.airwallexApiKey.steps.1') }}</li>
            <li>{{ $t('guide.airwallexApiKey.steps.2') }}</li>
            <li>{{ $t('guide.airwallexApiKey.steps.3') }}</li>
            <li>{{ $t('guide.airwallexApiKey.steps.4') }}</li>
            <li
              v-if="
                $t('guide.airwallexApiKey.steps.5') !==
                'guide.airwallexApiKey.steps.5'
              "
            >
              {{ $t('guide.airwallexApiKey.steps.5') }}
            </li>
          </ol>
        </div>

        <div class="mt-6">
          <img
            :src="airwallexApiKeyImg"
            alt="Adyen API Key Guide"
            class="border-border w-full rounded-lg border shadow-sm"
          />
        </div>
      </section>
    </div>
  </Modal>
</template>
