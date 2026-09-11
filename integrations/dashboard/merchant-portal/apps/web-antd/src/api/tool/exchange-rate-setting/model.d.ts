export interface IGenerateObj {
  code: number;
  msg: string;
  data: IData;
}

export interface ExchangeRateSetting {
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
  exchangeRateConfigId: string;
  ownerId: string;
  type: string;
  source: string;
  point: number;
  startTime: string;
  endTime: string;
  status: string;
  delFlag: string;
  remark: string;
}
