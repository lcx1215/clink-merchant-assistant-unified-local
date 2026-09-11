import { $t } from '@vben/locales';

export const webhookStatusOptions = () => [
  {
    label: $t('developer.statusActive'),
    value: '1',
    color: 'success',
  },
  {
    label: $t('developer.statusDisabled'),
    value: '0',
    color: 'error',
  },
];

export const rollOptions = () => [
  { label: $t('developer.now'), value: '1' },
  { label: $t('developer.in1hour'), value: '2' },
  { label: $t('developer.in24hours'), value: '3' },
  { label: $t('developer.in3days'), value: '4' },
  { label: $t('developer.in7days'), value: '5' },
];
