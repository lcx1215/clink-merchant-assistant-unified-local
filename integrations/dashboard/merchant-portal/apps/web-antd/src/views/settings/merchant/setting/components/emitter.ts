import { mitt } from '@vben/utils';

type MerchantEvent = {
  reload: void;
};

export const merchantEmitter = mitt<MerchantEvent>();
