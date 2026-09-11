import type { PageQuery } from '#/api/common';

export interface ClawRefundPageParams extends PageQuery {
  refundOrderId?: string;
  orderId?: string;
  customerId?: string;
  merchantId?: string;
  paymentInstrumentId?: string;
  statusSet?: number[];
  refundCurrency?: string;
  startCreateTime?: string;
  endCreateTime?: string;
}

export interface ClawRefundReviewData {
  refundOrderId: string;
  approved: boolean;
  reviewRemark?: string;
}

export interface ClawRefundVo {
  refundOrderId: string;
  orderId: string;
  invoicingId?: any;
  customerId: string;
  merchantId: string;
  tenantId: string;
  refundMerchantOrderId?: any;
  paymentInstrumentId: string;
  refundAmount: number;
  refundCurrency: string;
  extra: string;
  status: number;
  remark?: any;
  refundSuccessTime: string;
  createTime: string;
  merchantReferenceId?: any;
}
