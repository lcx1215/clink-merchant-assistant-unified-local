import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { useAppConfig } from '@vben/hooks';
import { useAccessStore, useLockStore } from '@vben/stores';

import { customerSupportAgentEnabled } from '#/api/portal/customer-support-agent';
import { useMerchantStore } from '#/store/merchant';
import { useTenantStore } from '#/store/tenant';
import { storageEnableStaging } from '#/utils/staging';

type AssistantHeaderProvider = () => Record<string, string>;
type AssistantWindow = Window & {
  __CLINK_ASSISTANT_AUTH_HEADERS__?: AssistantHeaderProvider;
};

const DISABLED_VALUES = new Set(['0', 'false', 'no', 'off']);

export function useMerchantPortalAssistantHost() {
  const accessStore = useAccessStore();
  const lockStore = useLockStore();
  const merchantStore = useMerchantStore();
  const tenantStore = useTenantStore();
  const { clientId: appClientId } = useAppConfig(
    import.meta.env,
    import.meta.env.PROD,
  );
  const viteEnv = import.meta.env as Record<string, string | undefined>;

  const environmentEnabled = computed(
    () =>
      !DISABLED_VALUES.has(
        String(viteEnv.VITE_CLINK_ASSISTANT_ENABLED || '')
          .trim()
          .toLowerCase(),
      ),
  );
  const assistantIdentityKey = computed(
    () =>
      `tenant:${tenantStore.currentTenantId || 'none'}|merchant:${
        merchantStore.currentMechantId || 'none'
      }`,
  );
  const platformEnabled = ref(false);
  const assistantEnabled = computed(
    () => environmentEnabled.value && platformEnabled.value,
  );
  const assistantSuspended = computed(
    () => lockStore.isLockScreen || accessStore.loginExpired,
  );
  let eligibilityRequestSequence = 0;

  watch(
    [
      () => accessStore.accessToken,
      () => accessStore.loginExpired,
      () => tenantStore.currentTenantId,
      () => merchantStore.currentMechantId,
    ],
    async ([accessToken, loginExpired, tenantId, merchantId]) => {
      const requestSequence = ++eligibilityRequestSequence;
      platformEnabled.value = false;
      if (
        !environmentEnabled.value ||
        !String(accessToken || '').trim() ||
        loginExpired ||
        !tenantId ||
        !merchantId
      ) {
        return;
      }

      try {
        const enabled = await customerSupportAgentEnabled();
        if (requestSequence === eligibilityRequestSequence) {
          platformEnabled.value = enabled === true;
        }
      } catch {
        // Platform access failures keep the assistant hidden.
      }
    },
    {
      flush: 'sync',
      immediate: true,
    },
  );

  const assistantHeaderProvider: AssistantHeaderProvider = () => {
    const headers: Record<string, string> = {};
    const token = String(accessStore.accessToken || '').trim();
    if (token) {
      headers.Authorization = /^(?:basic|bearer|digest)\s+/i.test(token)
        ? token
        : `Bearer ${token}`;
    }
    const clientId = String(appClientId || '').trim();
    if (clientId) {
      headers.ClientID = clientId;
    }
    if (storageEnableStaging()) {
      headers['x-clink-env'] = 'staging';
    }
    return headers;
  };

  onMounted(() => {
    (window as AssistantWindow).__CLINK_ASSISTANT_AUTH_HEADERS__ =
      assistantHeaderProvider;
  });

  onBeforeUnmount(() => {
    eligibilityRequestSequence += 1;
    platformEnabled.value = false;
    const win = window as AssistantWindow;
    if (win.__CLINK_ASSISTANT_AUTH_HEADERS__ === assistantHeaderProvider) {
      delete win.__CLINK_ASSISTANT_AUTH_HEADERS__;
    }
  });

  return {
    assistantEnabled,
    assistantIdentityKey,
    assistantSuspended,
  };
}
