import { mitt } from '@vben/utils';

type Emitter = {
  reload: void;
};

export const paymentMethodEmitter = mitt<Emitter>();
