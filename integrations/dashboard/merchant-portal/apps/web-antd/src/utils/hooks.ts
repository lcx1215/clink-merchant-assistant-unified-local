import { $t } from '@vben/locales';

import { useClipboard } from '@vueuse/core';
import { message } from 'ant-design-vue';

export function useCopy() {
  const { copy } = useClipboard({ legacy: true });
  async function copyText(text: string) {
    await copy(text);
    message.success($t('pages.common.copySuccess'));
  }

  return {
    copyText,
  };
}
