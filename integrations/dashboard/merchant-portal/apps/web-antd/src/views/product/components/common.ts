import { $t } from '@vben/locales';

export const priceTypeMap = () => ({
  SUBSCRIBE: $t('product.priceForm.typeOptions.recurring'),
  ONETIME: $t('product.priceForm.typeOptions.oneOff'),
});
