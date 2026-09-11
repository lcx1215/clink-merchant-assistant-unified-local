import { mitt } from '@vben/utils';

type Events = {
  toPayout: void;
};

export const emitter = mitt<Events>();
