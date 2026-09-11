import type { Handler } from '@vben/utils';

import { onMounted, onUnmounted } from 'vue';

import { mitt } from '@vben/utils';

export type CouponEvent = {
  /**
   * 刷新表格
   */
  query: void;
};

export const couponEvent = mitt<CouponEvent>();

export function useCouponEvent<Key extends keyof CouponEvent>(
  type: Key,
  handler: Handler<CouponEvent[Key]>,
) {
  onMounted(() => {
    couponEvent.on(type, handler);
  });

  onUnmounted(() => {
    couponEvent.off(type, handler);
  });
}
