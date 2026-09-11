import type { Ref } from 'vue';

import type { MigrationStatisticsInProgressResponse } from '#/api/migration/model';

import { computed } from 'vue';

import { $t } from '@vben/locales';

interface Activity {
  name: string;
  processed: string;
  errors: string;
  icon: string;
  key: string;
}

export function useActivity(
  data: Ref<MigrationStatisticsInProgressResponse | undefined>,
) {
  const activities = computed<Activity[]>(() => {
    if (!data.value) return [];
    const d = data.value;
    return [
      {
        name: $t('settings.migration.result.customers'),
        processed: String(d.customers.successNum),
        errors: String(d.customers.failNum),
        icon: 'i-mdi-account-group-outline',
        key: d.customers.objectType,
      },
      {
        name: $t('settings.migration.result.products'),
        processed: String(d.products.successNum),
        errors: String(d.products.failNum),
        icon: 'i-mdi-tag-outline',
        key: d.products.objectType,
      },
      {
        name: $t('settings.migration.result.paymentMethods'),
        processed: String(d.paymentMethods.successNum),
        errors: String(d.paymentMethods.failNum),
        icon: 'i-mdi-credit-card-outline',
        key: d.paymentMethods.objectType,
      },
      {
        name: $t('settings.migration.result.subscriptions'),
        processed: String(d.subscriptions.successNum),
        errors: String(d.subscriptions.failNum),
        icon: 'i-mdi-file-document-outline',
        key: d.subscriptions.objectType,
      },
      {
        name: $t('settings.migration.result.prices'),
        processed: String(d.prices.successNum),
        errors: String(d.prices.failNum),
        icon: 'i-mdi-currency-usd',
        key: d.prices.objectType,
      },
      {
        name: $t('settings.migration.result.invoices'),
        processed: String(d.invoices.successNum),
        errors: String(d.invoices.failNum),
        icon: 'i-mdi-file-invoice-outline',
        key: d.invoices.objectType,
      },
      {
        name: $t('settings.migration.result.promotionCode'),
        processed: String(d.promotionCodes.successNum),
        errors: String(d.promotionCodes.failNum),
        icon: 'i-mdi-tag-outline',
        key: d.promotionCodes.objectType,
      },
      {
        name: $t('settings.migration.result.coupons'),
        processed: String(d.coupons.successNum),
        errors: String(d.coupons.failNum),
        icon: 'i-mdi-tag-outline',
        key: d.coupons.objectType,
      },
    ];
  });

  return { activities };
}
