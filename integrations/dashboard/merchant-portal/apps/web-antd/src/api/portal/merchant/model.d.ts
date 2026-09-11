import type { Entity } from '#/api/system/tenant/model';

export interface SysMerchantVO {
  merchantId: string;
  merchantName: string;
  logo: string;
  logoUrl: string;
  timezone: string;
  contactName: string;
  contactPhone: string;
  contactInfo: any;
  contactEmail: string;
  countryCode: string;
  status: string;
  remark: string;
  entity: Entity;
}
