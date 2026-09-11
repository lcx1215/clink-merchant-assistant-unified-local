export type TaxConfigStatus = 'DISABLED' | 'DRAFT' | 'ENABLED' | string;

export type TaxConfigApiScope = 'platform' | 'system';

export interface TaxConfigApiScopeParam {
  apiScope?: TaxConfigApiScope;
}

export interface TaxConfigOption<T = number | string> {
  label: string;
  value: T;
}

export interface TaxConfigMeta {
  attributionTypeOptions: TaxConfigOption<number>[];
  filingTypeOptions: TaxConfigOption<string>[];
  ruleTypeOptions: TaxConfigOption<string>[];
  statusOptions: TaxConfigOption<string>[];
  taxChannelOptions: TaxConfigOption<string>[];
}

export interface TaxRuleConfigVo {
  ruleConfigId: string;
  tenantId?: string;
  merchantId?: string;
  attributionType?: number;
  ruleType?: string;
  enabled?: number;
  priority?: number;
  entityId?: string;
  paymentMethod?: string;
  country?: string;
  region?: string;
  filingType?: string;
  taxChannel?: string;
  taxChannelConfigId?: string;
  taxRate?: null | number | string;
  taxName?: string;
  jurisdictionName?: string;
  ext?: string;
  createTime?: string;
  updateTime?: string;
}

export interface TaxRuleConfigListQuery extends TaxConfigApiScopeParam {
  attributionType?: number;
  country?: string;
  enabled?: number;
  entityId?: string;
  filingType?: string;
  merchantId?: string;
  paymentMethod?: string;
  region?: string;
  ruleType?: string;
  taxChannelConfigId?: string;
  tenantId?: string;
}

export interface TaxRuleConfigInsertBo extends TaxConfigApiScopeParam {
  enabled: number;
  ext: string;
  excludedMerchantIds?: string[];
  filingType?: null | string;
  jurisdictionName?: null | string;
  merchantId?: null | string;
  merchantIds?: string[];
  paymentMethod?: null | string;
  priority: number;
  region?: null | string;
  ruleType: string;
  taxChannelConfigId: string;
  taxName?: null | string;
  taxRate?: null | number;
  country?: null | string;
  entityId?: null | string;
}

export interface TaxRuleConfigUpdateBo extends TaxRuleConfigInsertBo {
  ruleConfigId: string;
}

export interface TaxChannelConfigVo {
  taxChannelConfigId: string;
  tenantId?: string;
  merchantId?: string;
  attributionType?: number;
  taxChannel?: string;
  alias?: string;
  apiKeyMasked?: string;
  endpointUrl?: string;
  status?: TaxConfigStatus;
  ext?: string;
  createTime?: string;
  updateTime?: string;
}

export interface TaxChannelConfigListQuery extends TaxConfigApiScopeParam {
  alias?: string;
  attributionType?: number;
  merchantId?: string;
  status?: string;
  taxChannel?: string;
  tenantId?: string;
}

export interface TaxChannelConfigInsertBo extends TaxConfigApiScopeParam {
  alias?: null | string;
  attributionType: number;
  ext: string;
  status: string;
  taxChannel: string;
  apiKey: string;
  merchantId?: null | string;
  tenantId?: null | string;
}

export interface TaxChannelConfigUpdateBo extends TaxChannelConfigInsertBo {
  taxChannelConfigId: string;
}
