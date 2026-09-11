import { requestClient } from '#/api/request';

interface CustomerSupportAgentEnabled {
  enabled: boolean;
}

export async function customerSupportAgentEnabled() {
  const result = await requestClient.get<CustomerSupportAgentEnabled>(
    '/platform/customer-support-agent/enabled',
    {
      errorMessageMode: 'none',
    },
  );
  return result.enabled === true;
}
