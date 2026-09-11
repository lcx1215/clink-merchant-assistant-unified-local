import { requestClient } from '#/api/request';

export interface ShopifyBindingStatus {
  bindingId: string;
  tenantId: string;
  merchantId: string;
  merchantName?: string;
  channelType: string;
  shop: string;
  shopId?: string;
  shopName?: string;
  status: string;
  installedAt?: string;
  lastConnectedAt?: string;
  uninstalledAt?: string;
}

export interface ShopifyAuthorizeUrlRequest {
  merchantId?: string;
  shop: string;
  returnUrl?: string;
}

export interface ShopifyAuthorizeUrlResponse {
  authorizeUrl?: string;
  message?: string;
}

export interface ShopifyConnectSession {
  session: string;
  shop: string;
  host?: string;
  createdAt?: number;
}

export function getShopifyIntegrationEnabled(merchantId?: string) {
  return requestClient.get<boolean>('/platform/integration/shopify/enabled', {
    errorMessageMode: 'none',
    params: { merchantId },
  });
}

export function getShopifyBindingStatus(params: {
  merchantId?: string;
  shop?: string;
}) {
  return requestClient.get<ShopifyBindingStatus | null>(
    '/platform/integration/shopify/status',
    {
      errorMessageMode: 'none',
      params,
    },
  );
}

export function getShopifyConnectSession(session: string, merchantId?: string) {
  return requestClient.get<ShopifyConnectSession>(
    '/platform/integration/shopify/session',
    {
      errorMessageMode: 'none',
      params: { session, merchantId },
    },
  );
}

export function buildShopifyAuthorizeUrl(data: ShopifyAuthorizeUrlRequest) {
  return requestClient.post<ShopifyAuthorizeUrlResponse>(
    '/platform/integration/shopify/authorize-url',
    data,
    {
      errorMessageMode: 'none',
    },
  );
}
