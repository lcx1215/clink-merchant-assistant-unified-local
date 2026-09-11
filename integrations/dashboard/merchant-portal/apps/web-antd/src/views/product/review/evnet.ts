import { mitt } from '@vben/utils';

type ReviewEvent = {
  reload: void;
};

export const priceReviewEvent = mitt<ReviewEvent>();
