import type {
  BillingCard,
  BillingCardAddParams,
  BillingCardAddVo,
  BillingCardCustomerVo,
  BillingCardDetail,
  BillingCardRefreshVo,
  BillingCardUpdParams,
  BillingInvoiceListParams,
  BillingInvoiceRetryResult,
  BillingInvoiceRow,
  BillingSummary,
  CustomerUpdParams,
  RSAInfoResponseVo,
} from './model';

import type { PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

/**
 * 半托管月度账单 API。
 * 基础路径 /billingManagementInvoice，权限码 settlement:billingManagementInvoice:list。
 * 仅返回登录商户自身数据（后端自动隔离）。
 */

/** 摘要区：最近一期账单（无账单时各字段为 null） */
export function getBillingSummary() {
  return requestClient.get<BillingSummary>(
    '/settlement/billingManagementInvoice/summary',
  );
}

/** 月度账单列表（分页，按 billingMonth 倒序） */
export function getBillingInvoiceList(params: BillingInvoiceListParams) {
  return requestClient.get<PageResult<BillingInvoiceRow>>(
    '/settlement/billingManagementInvoice/list',
    { params },
  );
}

/** 手动重试扣款：使用当前默认扣款卡发起 MIT 扣款 */
export function retryBillingInvoicePayment(invoiceNo: string) {
  return requestClient.post<BillingInvoiceRetryResult>(
    `/settlement/billingManagementInvoice/${encodeURIComponent(invoiceNo)}/retryPayment`,
  );
}

// 发票 PDF / 明细 CSV 下载：ossId 取账单行的 invoicePdfOssId / detailCsvOssId，
// 直接复用现成 #/api/system/oss 的 ossDownload + ossInfo（取文件名），此处不再包一层。

/* -------------------------------------------------------------------------
 * 扣款卡管理 /billingCard：登录态 = 被扣款商户本人，服务端按收款商户号隔离。
 * ---------------------------------------------------------------------- */

/** 扣款卡列表（登录商户名下，标记默认卡） */
export function getBillingCardList(options?: { signal?: AbortSignal }) {
  return requestClient.get<BillingCard[]>('/platform/billingCard/list', {
    signal: options?.signal,
  });
}

/** 扣款卡详情（账单地址及持卡人等敏感字段已由服务端解密） */
export function getBillingCardDetail(id: string) {
  return requestClient.get<BillingCardDetail | null>(
    `/platform/billingCard/${encodeURIComponent(id)}`,
  );
}

/**
 * 添加卡：① wallet 建卡 ② 0 元执行单绑 token ③ 回写 BIN。
 * 绑 token 异步，凭返回的 paymentExecutionId 轮询绑卡结果。
 * encryptedData / cvv 由前端使用 public-key 接口返回的 RSA 公钥加密后提交。
 */
export function addBillingCard(data: BillingCardAddParams) {
  return requestClient.post<BillingCardAddVo>('/platform/billingCard', data);
}

/** 编辑卡账单地址（id 走 path，customerId 由登录态填充） */
export function updateBillingCard(id: string, data: BillingCardUpdParams) {
  return requestClient.putWithMsg<boolean>(`/platform/billingCard/${id}`, data);
}

/** 删除卡 */
export function deleteBillingCard(id: string) {
  return requestClient.deleteWithMsg<boolean>(`/platform/billingCard/${id}`);
}

/** 设为默认卡 */
export function setDefaultBillingCard(id: string) {
  return requestClient.postWithMsg<boolean>(
    `/platform/billingCard/${id}/default`,
  );
}

/** 更新登录客户的账单联系信息（客户维度，非单卡） */
export function updateBillingInfo(data: CustomerUpdParams) {
  return requestClient.putWithMsg<boolean>(
    '/platform/billingCard/billingInfo',
    data,
  );
}

/** 获取登录客户账单联系信息（邮箱/地址已解密，含 customerId） */
export function getBillingCustomerInfo(options?: { signal?: AbortSignal }) {
  return requestClient.get<BillingCardCustomerVo>(
    '/platform/billingCard/customerInfo',
    { signal: options?.signal },
  );
}

/** 绑卡结果刷新：按执行单 id 查绑卡状态，供加卡后轮询 */
export function refreshBillingCard(paymentExecutionId: string) {
  return requestClient.get<BillingCardRefreshVo>(
    `/platform/billingCard/refresh/${paymentExecutionId}`,
  );
}

/** 获取加密公钥：前端加密卡号/CVV 用 */
export function getBillingCardPublicKey() {
  return requestClient.get<RSAInfoResponseVo>(
    '/platform/billingCard/public-key',
  );
}
