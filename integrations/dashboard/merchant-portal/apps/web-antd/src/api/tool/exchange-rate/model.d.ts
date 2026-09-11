export interface ExchangeRate {
  id: string;
  exchangeRateId: string;
  source: string;
  base: string;
  target: string;
  rate: string;
  startTime: string;
  endTime?: any;
  remark?: any;
  amount?: any;
  lastUpdate: string;
  createBy: string;
  createTime: string;
}

export interface FeeExchangeRate {
  createBy: string;
  createTime: string;
  updateBy?: any;
  updateTime?: any;
  exchangeRateConfigId: string;
  ownerId: string;
  type: string;
  source: string;
  point: number;
  startTime: string;
  endTime?: any;
  status: string;
  delFlag: string;
  remark?: any;
}
