export interface FeeContract {
  id: string;
  subjectType: number;
  merchantId: string;
  feeType: string;
  feeRate: number | string;
  fixedFee: number | string;
  currency: string;
  effectiveTime: string;
}

export interface DepositContract {
  id: string;
  subjectType: number;
  merchantId: string;
  depositRate: number;
  totalCeilingDeposit: number;
  currency: string;
  effectiveTime: string;
}
