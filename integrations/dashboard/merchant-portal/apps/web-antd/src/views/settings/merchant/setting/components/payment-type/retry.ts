import { ref } from 'vue';

import { createGlobalState } from '@vueuse/core';

export const useRetryState = createGlobalState(() => {
  const enableRetry = ref(false);
  const allowEditRetry = ref(false);

  return {
    enableRetry,
    allowEditRetry,
  };
});
