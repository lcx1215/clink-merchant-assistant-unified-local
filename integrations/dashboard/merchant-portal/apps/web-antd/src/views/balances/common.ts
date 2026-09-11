import { mitt } from '@vben/utils';

type Events = {
  /**
   * 取消提现
   */
  cancelPayout: void;
  /**
   * 发起提现
   */
  payout: void;
};

export const emitter = mitt<Events>();
