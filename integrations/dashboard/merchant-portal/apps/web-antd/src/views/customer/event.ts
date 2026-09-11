import type { Handler } from '@vben/utils';

import { onMounted, onUnmounted } from 'vue';

import { mitt } from '@vben/utils';

export type CustomerEvent = {
  /**
   * 刷新表格
   */
  query: void;
};

export const customerEvent = mitt<CustomerEvent>();

export function useCustomerEvent<Key extends keyof CustomerEvent>(
  type: Key,
  handler: Handler<CustomerEvent[Key]>,
) {
  onMounted(() => {
    customerEvent.on(type, handler);
  });

  onUnmounted(() => {
    customerEvent.off(type, handler);
  });
}
