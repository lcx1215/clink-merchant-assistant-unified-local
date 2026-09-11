import type { AxiosResponse } from '@vben/request';

import type { PspBillListParams, PspBillRow } from './model';

import type { PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

/**
 * 查询渠道账单列表
 */
export function pspBillList(params: PspBillListParams) {
  return requestClient.get<PageResult<PspBillRow>>('/platform/pspbill/list', {
    params,
  });
}

/**
 * 下载渠道账单 zip 包
 * 后端 Content-Type: application/zip；走 blob，HTTP 200 下的 JSON 错误体由调用方按 blob.type 兜底
 * 返回原生响应（isReturnNativeResponse）以便从 Content-Disposition 头取后端文件名，前端不再拼名
 * errorMessageMode: 'none' — 让调用方统一处理错误文案，避免后端 i18n key（如 `service.not.available`）直出
 */
export function pspBillDownload(recordIds: string[]) {
  return requestClient.post<AxiosResponse<Blob>>(
    '/platform/pspbill/download',
    { recordIds },
    {
      errorMessageMode: 'none',
      isReturnNativeResponse: true,
      responseType: 'blob',
    },
  );
}
