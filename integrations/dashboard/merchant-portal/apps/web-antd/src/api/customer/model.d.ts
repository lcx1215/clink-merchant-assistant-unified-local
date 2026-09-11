export interface IBillingAddressJson {
  city: any;
  country: string;
  line1: any;
  line2: any;
  postalCode: any;
  status: any;
}

export interface IBillingAddressJson {
  city: string;
  country: string;
  line1: string;
  line2: string;
  postalCode: string;
  status: any;
  region: string;
}

export interface IPaymentInstrumentList {
  paymentInstrumentId: string;
  paymentInstrumentType: string;
  cardLastFour: string;
  cardholderName: string;
  expiryYear: string;
  expiryMonth: string;
  billingAddressJson: IBillingAddressJson;
  cardType: string;
  issuerRegion: string;
  issuerBank: string;
  cardScheme: string;
  extInfo: any;
  createdTime: any;
}

export interface CustomerInfo {
  customerId: string;
  name: string;
  email: string;
  locale: string;
  billingAddressJson: IBillingAddressJson;
  taxInfo: any;
  defaultPiId: any;
  createTime: string;
  paymentInstrumentList: IPaymentInstrumentList[];
  mirroring: boolean;
  metadata: null | Record<string, string>;
}
