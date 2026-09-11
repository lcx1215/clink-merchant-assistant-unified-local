<script setup lang="ts">
import { computed } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { usePreferences } from '@vben/preferences';

import step2Cn from './img/2-cn.png';
import step2En from './img/2-en.png';
import step3Cn from './img/3-cn.png';
import step3En from './img/3-en.png';

const [Modal] = useVbenModal({
  title: $t('settings.migration.modal.title'),
  class: 'w-[800px]',
  footer: false,
});

const { locale } = usePreferences();
const getStep2Image = computed(() => {
  if (locale.value === 'zh-CN') {
    return step2Cn;
  }
  return step2En;
});

const getStep3Image = computed(() => {
  if (locale.value === 'zh-CN') {
    return step3Cn;
  }
  return step3En;
});
</script>

<template>
  <Modal>
    <div class="p-4 text-base">
      <div class="mb-6 text-gray-600">
        {{ $t('settings.migration.modal.subtitle') }}
      </div>

      <div class="flex flex-col gap-8">
        <!-- Step 1 -->
        <div class="flex gap-4">
          <div class="flex-none">
            <div
              class="bg-primary/10 text-primary flex h-8 w-8 items-center justify-center rounded-full font-bold"
            >
              1
            </div>
          </div>
          <div class="flex-1">
            <div class="font-bold text-gray-900">
              {{ $t('settings.migration.modal.step1.title') }}
            </div>
            <div class="mt-1 text-gray-600">
              <i18n-t keypath="settings.migration.modal.step1.desc">
                <template #link>
                  <a
                    href="https://dashboard.stripe.com/"
                    target="_blank"
                    class="text-primary hover:underline"
                  >
                    {{ $t('settings.migration.modal.step1.linkText') }}
                  </a>
                </template>
              </i18n-t>
            </div>
          </div>
        </div>

        <!-- Step 2 -->
        <div class="flex gap-4">
          <div class="flex-none">
            <div
              class="bg-primary/10 text-primary flex h-8 w-8 items-center justify-center rounded-full font-bold"
            >
              2
            </div>
          </div>
          <div class="flex-1">
            <div class="font-bold text-gray-900">
              {{ $t('settings.migration.modal.step2.title') }}
            </div>
            <div class="mt-1 text-gray-600">
              {{ $t('settings.migration.modal.step2.desc') }}
            </div>
            <div
              class="mt-3 flex w-full items-center justify-center rounded border border-gray-200 bg-gray-50 text-gray-400"
            >
              <!-- Placeholder for image -->
              <img class="w-full" :src="getStep2Image" alt="Step 2 Image" />
            </div>
          </div>
        </div>

        <!-- Step 3 -->
        <div class="flex gap-4">
          <div class="flex-none">
            <div
              class="bg-primary/10 text-primary flex h-8 w-8 items-center justify-center rounded-full font-bold"
            >
              3
            </div>
          </div>
          <div class="flex-1">
            <div class="font-bold text-gray-900">
              {{ $t('settings.migration.modal.step3.title') }}
            </div>
            <div class="mt-1 text-gray-600">
              <i18n-t keypath="settings.migration.modal.step3.desc">
                <template #name>
                  <code class="rounded bg-gray-100 px-1">Clinkbill</code>
                </template>
                <template #url>
                  <code class="rounded bg-gray-100 px-1">
                    https://clinkbill.com/
                  </code>
                </template>
              </i18n-t>
            </div>
            <div
              class="mt-3 flex w-full items-center justify-center rounded border border-gray-200 bg-gray-50 text-gray-400"
            >
              <!-- Placeholder for image -->
              <img class="w-full" :src="getStep3Image" alt="Step 3 Image" />
            </div>
          </div>
        </div>

        <!-- Step 4 -->
        <div class="flex gap-4">
          <div class="flex-none">
            <div
              class="bg-primary/10 text-primary flex h-8 w-8 items-center justify-center rounded-full font-bold"
            >
              4
            </div>
          </div>
          <div class="flex-1">
            <div class="font-bold text-gray-900">
              {{ $t('settings.migration.modal.step4.title') }}
            </div>
            <div class="mt-1 text-gray-600">
              {{ $t('settings.migration.modal.step4.desc') }}
            </div>
            <div class="mt-4 flex gap-12">
              <div class="flex-1">
                <div class="mb-2 border-b pb-2 font-semibold">
                  {{ $t('settings.migration.modal.step4.read') }}
                </div>
                <ul class="list-disc space-y-1 pl-5 text-gray-600">
                  <li>
                    {{ $t('settings.migration.modal.permissions.connect') }}
                  </li>
                  <li>
                    {{ $t('settings.migration.modal.permissions.files') }}
                  </li>
                  <li>
                    {{ $t('settings.migration.modal.permissions.products') }}
                  </li>
                  <li>
                    {{ $t('settings.migration.modal.permissions.billing') }}
                  </li>
                  <li>
                    {{ $t('settings.migration.modal.permissions.customers') }}
                  </li>
                  <li>
                    {{
                      $t('settings.migration.modal.permissions.paymentMethods')
                    }}
                  </li>
                  <li>Charges and Refunds</li>
                </ul>
              </div>
              <div class="flex-1">
                <div class="mb-2 border-b pb-2 font-semibold">
                  {{ $t('settings.migration.modal.step4.write') }}
                </div>
                <ul class="list-disc space-y-1 pl-5 text-gray-600">
                  <li>
                    {{ $t('settings.migration.modal.permissions.webhook') }}
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        <!-- Step 5 -->
        <div class="flex gap-4">
          <div class="flex-none">
            <div
              class="bg-primary/10 text-primary flex h-8 w-8 items-center justify-center rounded-full font-bold"
            >
              5
            </div>
          </div>
          <div class="flex-1">
            <div class="font-bold text-gray-900">
              {{ $t('settings.migration.modal.step5.title') }}
            </div>
            <div class="mt-1 text-gray-600">
              {{ $t('settings.migration.modal.step5.desc') }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </Modal>
</template>
