<script lang="ts" setup>
import { $t } from '@vben/locales';

defineOptions({ name: 'TermsConsent' });

const TERMS_URL = 'https://clinkbill.com/terms';
const PRIVACY_URL = 'https://clinkbill.com/privacy';
</script>

<template>
  <i18n-t
    scope="global"
    keypath="authentication.termsConsent"
    tag="div"
    class="text-muted-foreground mt-3 text-center text-[0.8rem]"
  >
    <template #terms>
      <a
        :href="TERMS_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="text-primary hover:underline"
      >
        {{ $t('authentication.terms') }}
      </a>
    </template>
    <template #privacy>
      <a
        :href="PRIVACY_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="text-primary hover:underline"
      >
        {{ $t('authentication.privacyPolicy') }}
      </a>
    </template>
  </i18n-t>
</template>
