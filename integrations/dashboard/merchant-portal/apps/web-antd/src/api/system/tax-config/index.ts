import type {
  TaxChannelConfigInsertBo,
  TaxChannelConfigListQuery,
  TaxChannelConfigUpdateBo,
  TaxChannelConfigVo,
  TaxConfigApiScope,
  TaxConfigApiScopeParam,
  TaxConfigMeta,
  TaxConfigOption,
  TaxRuleConfigInsertBo,
  TaxRuleConfigListQuery,
  TaxRuleConfigUpdateBo,
  TaxRuleConfigVo,
  TaxConfigStatus,
} from './model';

import type { PageQuery, PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

type TaxRuleConfigListResp = PageResult<TaxRuleConfigVo> & {
  code?: number;
  msg?: string;
};
type TaxChannelConfigListResp = PageResult<TaxChannelConfigVo> & {
  code?: number;
  msg?: string;
};

function getApiPrefix(apiScope?: TaxConfigApiScope) {
  return apiScope === 'system' ? '/platform' : '/platform/system';
}

function getTaxConfigUrl(
  apiScope: TaxConfigApiScope | undefined,
  path: string,
) {
  return `${getApiPrefix(apiScope)}${path}`;
}

function splitParams<T extends TaxConfigApiScopeParam>(params?: T) {
  const apiScope = params?.apiScope;
  const requestParams = { ...(params ?? {}) };
  delete requestParams.apiScope;
  return {
    apiScope,
    params: requestParams as Omit<T, 'apiScope'>,
  };
}

function splitPayload<T extends TaxConfigApiScopeParam>(data: T) {
  const apiScope = data.apiScope;
  const payload = { ...data };
  delete payload.apiScope;
  return {
    apiScope,
    payload: payload as Omit<T, 'apiScope'>,
  };
}

export function taxConfigMeta(params?: TaxConfigApiScopeParam) {
  const { apiScope } = splitParams(params);
  return requestClient.get<TaxConfigMeta>(
    getTaxConfigUrl(apiScope, '/tax_config/meta'),
  );
}

export function taxConfigMorMerchantOptions(params?: TaxConfigApiScopeParam) {
  const { apiScope } = splitParams(params);
  return requestClient.get<TaxConfigOption<string>[]>(
    getTaxConfigUrl(apiScope, '/tax_config/mor_merchant_options'),
  );
}

export function taxRuleConfigList(params?: PageQuery & TaxRuleConfigListQuery) {
  const { apiScope, params: requestParams } = splitParams(params);
  return requestClient.get<TaxRuleConfigListResp>(
    getTaxConfigUrl(apiScope, '/tax_rule_config/list'),
    { params: requestParams },
  );
}

export function taxRuleConfigInfo(
  ruleConfigId: string,
  params?: TaxConfigApiScopeParam,
) {
  const { apiScope } = splitParams(params);
  return requestClient.get<TaxRuleConfigVo>(
    getTaxConfigUrl(apiScope, `/tax_rule_config/${ruleConfigId}`),
  );
}

export function taxRuleConfigAdd(data: TaxRuleConfigInsertBo) {
  const { apiScope, payload } = splitPayload(data);
  return requestClient.postWithMsg<void>(
    getTaxConfigUrl(apiScope, '/tax_rule_config'),
    payload,
  );
}

export function taxRuleConfigUpdate(data: TaxRuleConfigUpdateBo) {
  const { apiScope, payload } = splitPayload(data);
  return requestClient.putWithMsg<void>(
    getTaxConfigUrl(apiScope, '/tax_rule_config'),
    payload,
  );
}

export function taxRuleConfigChangeEnabled(data: {
  apiScope?: TaxConfigApiScopeParam['apiScope'];
  enabled: 0 | 1;
  ruleConfigId: string;
}) {
  const { apiScope, payload } = splitPayload(data);
  return requestClient.putWithMsg<boolean>(
    getTaxConfigUrl(apiScope, '/tax_rule_config/changeEnabled'),
    payload,
  );
}

export function taxRuleConfigDelete(
  ruleConfigIds: string,
  params?: TaxConfigApiScopeParam,
) {
  const { apiScope } = splitParams(params);
  return requestClient.deleteWithMsg<boolean>(
    getTaxConfigUrl(apiScope, `/tax_rule_config/${ruleConfigIds}`),
  );
}

export function taxChannelConfigList(
  params?: PageQuery & TaxChannelConfigListQuery,
) {
  const { apiScope, params: requestParams } = splitParams(params);
  return requestClient.get<TaxChannelConfigListResp>(
    getTaxConfigUrl(apiScope, '/tax_channel_config/list'),
    {
      params: requestParams,
    },
  );
}

export function taxChannelConfigInfo(
  taxChannelConfigId: string,
  params?: TaxConfigApiScopeParam,
) {
  const { apiScope } = splitParams(params);
  return requestClient.get<TaxChannelConfigVo>(
    getTaxConfigUrl(apiScope, `/tax_channel_config/${taxChannelConfigId}`),
  );
}

export function taxChannelConfigAdd(data: TaxChannelConfigInsertBo) {
  const { apiScope, payload } = splitPayload(data);
  return requestClient.postWithMsg<void>(
    getTaxConfigUrl(apiScope, '/tax_channel_config'),
    payload,
  );
}

export function taxChannelConfigUpdate(data: TaxChannelConfigUpdateBo) {
  const { apiScope, payload } = splitPayload(data);
  return requestClient.putWithMsg<void>(
    getTaxConfigUrl(apiScope, '/tax_channel_config'),
    payload,
  );
}

export function taxChannelConfigChangeStatus(data: {
  apiScope?: TaxConfigApiScopeParam['apiScope'];
  status: TaxConfigStatus;
  taxChannelConfigId: string;
}) {
  const { apiScope, payload } = splitPayload(data);
  return requestClient.putWithMsg<boolean>(
    getTaxConfigUrl(apiScope, '/tax_channel_config/changeStatus'),
    payload,
  );
}

export function taxChannelConfigDelete(
  taxChannelConfigIds: string,
  params?: TaxConfigApiScopeParam,
) {
  const { apiScope } = splitParams(params);
  return requestClient.deleteWithMsg<boolean>(
    getTaxConfigUrl(apiScope, `/tax_channel_config/${taxChannelConfigIds}`),
  );
}
