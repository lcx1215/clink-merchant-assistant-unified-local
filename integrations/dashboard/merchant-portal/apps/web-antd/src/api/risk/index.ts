import type {
  CursorPageVo,
  ListEntry,
  ListQuery,
  ListSummary,
  ListType,
  MerchantRule,
  PageVo,
  RiskHit,
  RiskHitDetail,
  RiskHitQuery,
  RuleQuery,
} from './model';

import { requestClient } from '../request';

// ============ Rules ============

export function ruleList(params?: RuleQuery) {
  return requestClient.get<PageVo<MerchantRule>>('/risk/merchant/rules', {
    params,
  });
}

export function ruleGet(ruleId: string) {
  return requestClient.get<MerchantRule>(`/risk/merchant/rules/${ruleId}`);
}

export function ruleCreate(data: MerchantRule) {
  return requestClient.post<string>('/risk/merchant/rules', data);
}

export function ruleUpdate(ruleId: string, data: MerchantRule) {
  return requestClient.put<void>(`/risk/merchant/rules/${ruleId}`, data);
}

export function ruleDelete(ruleId: string) {
  return requestClient.deleteWithMsg<void>(`/risk/merchant/rules/${ruleId}`);
}

export function ruleToggle(ruleId: string, enabled: boolean) {
  return requestClient.postWithMsg<void>(
    `/risk/merchant/rules/${ruleId}/toggle`,
    { enabled },
  );
}

export function ruleSwapPriority(ruleIdA: string, ruleIdB: string) {
  return requestClient.postWithMsg<void>('/risk/merchant/rules/swap-priority', {
    ruleIdA,
    ruleIdB,
  });
}

// ============ Lists ============

export function listEntries(params: ListQuery) {
  return requestClient.get<PageVo<ListEntry>>('/risk/merchant/list', {
    params,
  });
}

export function listSummary() {
  return requestClient.get<ListSummary>('/risk/merchant/list/summary');
}

export function listEntryAdd(data: ListEntry) {
  return requestClient.post<string>('/risk/merchant/list/entry', data);
}

export function listEntryRemove(entryId: string) {
  return requestClient.deleteWithMsg<void>(
    `/risk/merchant/list/entry/${entryId}`,
  );
}

/**
 * CSV 导入。前端调用前应预检文件行数 ≤ 1000（后端 BO 校验 + service 兜底）。
 */
export function listImport(file: File, listType: ListType) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('listType', listType);
  return requestClient.postWithMsg<number>('/risk/merchant/list/import', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

/** 下载 CSV 模板（blob） */
export function listTemplate() {
  return requestClient.get('/risk/merchant/list/template', {
    responseType: 'blob',
  });
}

// ============ Hits ============

export function hitList(params?: RiskHitQuery) {
  return requestClient.get<CursorPageVo<RiskHit>>('/risk/merchant/hits', { params });
}

export function hitDetail(
  paymentExecutionDetailId: string,
  evaluateTime: string,
) {
  return requestClient.get<RiskHitDetail>(
    `/risk/merchant/hits/${paymentExecutionDetailId}`,
    { params: { evaluateTime } },
  );
}

export function hitMarkFalsePositive(
  paymentExecutionDetailId: string,
  evaluateTime: string,
) {
  return requestClient.postWithMsg<void>(
    `/risk/merchant/hits/${paymentExecutionDetailId}/false-positive`,
    {},
    { params: { evaluateTime } },
  );
}
