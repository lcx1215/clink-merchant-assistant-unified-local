export interface RoutePropertiesExt {
  [key: string]: any;
}

export interface BaseProperties {
  channelConfigId: string;
  channelCode: string;
  paymentMethodList: string[];
  cardSchemeList: string[];
  currencyList: string[];
  countryCodeList: string[];
  supportsPasswordlessPayment?: boolean;
  isActive?: number;
  ext?: RoutePropertiesExt;
}

export type BasePropertiesAdd = BaseProperties;

export interface BasePropertiesUpdate extends BaseProperties {
  routingPropertiesId: string;
}

export interface RoutePropertiesEntity {
  routingPropertiesId: string;
  channelConfigId: string;
  channelCode: string;
  merchantId: string;
  paymentMethod: string;
  cardSchemeList: string[];
  currencyList: string[];
  settlementCurrencyList: string[];
  countryCodeList: string[];
  supportsPasswordlessPayment?: boolean;
  ext?: RoutePropertiesExt;
  isActive: number;
  routingPropertiesAttribution?: number;
}
