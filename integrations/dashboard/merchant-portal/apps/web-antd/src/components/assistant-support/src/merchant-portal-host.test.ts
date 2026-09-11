import type { ComputedRef } from 'vue';

import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, reactive } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface HostState {
  assistantEnabled: ComputedRef<boolean>;
  assistantIdentityKey: ComputedRef<string>;
}

interface MockStores {
  access: {
    accessToken: null | string;
    loginExpired: boolean;
  };
  lock: {
    isLockScreen: boolean;
  };
  merchant: {
    currentMechantId?: string;
  };
  tenant: {
    currentTenantId?: string;
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe('merchant portal assistant access', () => {
  let enabledApi: ReturnType<typeof vi.fn>;
  let stores: MockStores;
  const wrappers: Array<ReturnType<typeof mount>> = [];

  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    enabledApi = vi.fn();
    stores = {
      access: reactive({
        accessToken: 'access-token',
        loginExpired: false,
      }),
      lock: reactive({
        isLockScreen: false,
      }),
      merchant: reactive({
        currentMechantId: 'mcht_a',
      }),
      tenant: reactive({
        currentTenantId: 'tnt_a',
      }),
    };

    vi.doMock('#/api/portal/customer-support-agent', () => ({
      customerSupportAgentEnabled: enabledApi,
    }));
    vi.doMock('@vben/hooks', () => ({
      useAppConfig: () => ({
        clientId: 'client-id',
      }),
    }));
    vi.doMock('@vben/stores', () => ({
      useAccessStore: () => stores.access,
      useLockStore: () => stores.lock,
    }));
    vi.doMock('#/store/merchant', () => ({
      useMerchantStore: () => stores.merchant,
    }));
    vi.doMock('#/store/tenant', () => ({
      useTenantStore: () => stores.tenant,
    }));
    vi.doMock('#/utils/staging', () => ({
      storageEnableStaging: () => false,
    }));
  });

  afterEach(() => {
    for (const wrapper of wrappers.splice(0)) {
      wrapper.unmount();
    }
    vi.unstubAllEnvs();
  });

  async function mountHost() {
    const { useMerchantPortalAssistantHost } =
      await import('./merchant-portal-host');
    let state: HostState | undefined;
    const wrapper = mount(
      defineComponent({
        setup() {
          state = useMerchantPortalAssistantHost();
          return () => h('div');
        },
      }),
    );
    wrappers.push(wrapper);
    if (!state) {
      throw new Error('Expected merchant portal assistant host state.');
    }
    return state;
  }

  it('keeps the entry hidden when the environment kill switch is disabled', async () => {
    vi.stubEnv('VITE_CLINK_ASSISTANT_ENABLED', 'false');

    const state = await mountHost();
    await flushPromises();

    expect(state.assistantEnabled.value).toBe(false);
    expect(enabledApi).not.toHaveBeenCalled();
  });

  it('starts hidden and shows only after the platform allows the user', async () => {
    const eligibility = deferred<boolean>();
    enabledApi.mockReturnValue(eligibility.promise);

    const state = await mountHost();

    expect(state.assistantEnabled.value).toBe(false);
    expect(enabledApi).toHaveBeenCalledOnce();

    eligibility.resolve(true);
    await flushPromises();

    expect(state.assistantEnabled.value).toBe(true);
  });

  it('stays hidden when the platform denies the user or the request fails', async () => {
    enabledApi
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('platform unavailable'));

    const deniedState = await mountHost();
    await flushPromises();
    expect(deniedState.assistantEnabled.value).toBe(false);

    stores.merchant.currentMechantId = 'mcht_b';
    await flushPromises();

    expect(enabledApi).toHaveBeenCalledTimes(2);
    expect(deniedState.assistantEnabled.value).toBe(false);
  });

  it('waits for login and merchant identity before checking access', async () => {
    stores.access.accessToken = null;
    stores.merchant.currentMechantId = undefined;
    enabledApi.mockResolvedValue(true);

    const state = await mountHost();
    await flushPromises();

    expect(enabledApi).not.toHaveBeenCalled();
    expect(state.assistantEnabled.value).toBe(false);

    stores.access.accessToken = 'new-access-token';
    stores.merchant.currentMechantId = 'mcht_a';
    await flushPromises();

    expect(enabledApi).toHaveBeenCalledOnce();
    expect(state.assistantEnabled.value).toBe(true);
  });

  it('hides immediately and rechecks when the merchant changes', async () => {
    enabledApi.mockResolvedValueOnce(true);
    const recheck = deferred<boolean>();
    enabledApi.mockReturnValueOnce(recheck.promise);

    const state = await mountHost();
    await flushPromises();
    expect(state.assistantEnabled.value).toBe(true);

    stores.merchant.currentMechantId = 'mcht_b';

    expect(state.assistantIdentityKey.value).toBe(
      'tenant:tnt_a|merchant:mcht_b',
    );
    expect(state.assistantEnabled.value).toBe(false);
    expect(enabledApi).toHaveBeenCalledTimes(2);

    recheck.resolve(true);
    await flushPromises();
    expect(state.assistantEnabled.value).toBe(true);
  });

  it('ignores an old response after the authenticated identity changes', async () => {
    const firstCheck = deferred<boolean>();
    const secondCheck = deferred<boolean>();
    enabledApi
      .mockReturnValueOnce(firstCheck.promise)
      .mockReturnValueOnce(secondCheck.promise);

    const state = await mountHost();
    stores.merchant.currentMechantId = 'mcht_b';

    secondCheck.resolve(false);
    await flushPromises();
    firstCheck.resolve(true);
    await flushPromises();

    expect(enabledApi).toHaveBeenCalledTimes(2);
    expect(state.assistantEnabled.value).toBe(false);
  });
});
