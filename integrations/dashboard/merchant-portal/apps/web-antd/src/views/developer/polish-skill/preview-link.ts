const marketplaceLinks = {
  development: 'https://www.clinkbill.dev/skills',
  production: 'https://www.clinkbill.com/skills',
  staging: 'https://uat-www.clinkbill.com/skills',
  test: 'https://www.clinkbill.dev/skills',
  uat: 'https://uat-www.clinkbill.com/skills',
};

export function buildMarketplacePreviewUrl(mode: string, merchantId?: string) {
  const link = marketplaceLinks[mode as keyof typeof marketplaceLinks];
  if (!link || !merchantId) {
    return undefined;
  }

  const url = new URL(link);
  url.searchParams.set('merchantId', merchantId);
  return url.toString();
}

export function resolveMarketplaceMerchantId(
  lastSelectedMerchantId?: string,
  currentMerchantId?: string,
) {
  return lastSelectedMerchantId ?? currentMerchantId;
}
