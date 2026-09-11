export interface BankData {
  createBy: string;
  createTime: string;
  updateBy?: any;
  updateTime?: any;
  bankCode: string;
  bankName: string;
  swiftBic?: any;
  iban?: any;
  countryCode: string;
}

export interface BankOptions {
  bankCode: string;
  bankName: string;
}
