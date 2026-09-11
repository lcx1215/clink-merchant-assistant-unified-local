import { useClipboard } from '@vueuse/core';
import { message } from 'ant-design-vue';

export function useCopy() {
  const { copy } = useClipboard({ legacy: true });
  async function copyText(text: string) {
    await copy(text);
    message.success('复制成功');
  }

  return {
    copyText,
  };
}
