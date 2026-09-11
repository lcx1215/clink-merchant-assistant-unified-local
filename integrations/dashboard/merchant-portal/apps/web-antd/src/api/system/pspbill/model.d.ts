import type { PageQuery } from '#/api/common';

export interface PspBillRow {
  id: string;
  tenantId: string;
  merchantId: string;
  channelCode: string;
  channelMerCode?: string;
  dataDay: string;
  dataType?: number | string;
  fileName: string;
  fileUrl?: string;
  fileSize: number;
  fetchTime?: string;
  createTime: string;
}

export interface PspBillListParams extends PageQuery {
  channelCode?: string;
  /** 报告类型：取自字典 channel_bill_type，单选码值，未选 = 全部 */
  dataType?: string;
  /** 起始月份首日，格式 yyyy-MM-dd */
  start?: string;
  /** 结束月份末日，格式 yyyy-MM-dd */
  end?: string;
}
