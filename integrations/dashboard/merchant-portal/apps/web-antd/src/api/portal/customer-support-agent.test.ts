import { beforeEach, describe, expect, it, vi } from 'vitest';

import { customerSupportAgentEnabled } from './customer-support-agent';

const requestClientGet = vi.hoisted(() => vi.fn());

vi.mock('#/api/request', () => ({
  requestClient: {
    get: requestClientGet,
  },
}));

describe('customer support Agent platform access API', () => {
  beforeEach(() => {
    requestClientGet.mockReset();
  });

  it('checks the current authenticated user without sending an email', async () => {
    requestClientGet.mockResolvedValue({
      enabled: true,
    });

    await expect(customerSupportAgentEnabled()).resolves.toBe(true);

    expect(requestClientGet).toHaveBeenCalledWith(
      '/platform/customer-support-agent/enabled',
      {
        errorMessageMode: 'none',
      },
    );
  });
});
