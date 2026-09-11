export interface IRoles {
  roleId: string;
  roleName: string;
  roleType: any;
  roleKey: string;
  menuCheckStrictly: any;
  status: string;
  remark: any;
  createTime: any;
  flag: boolean;
  platformAdmin: boolean;
}

export interface IContactInfo {
  userId: string;
  tenantId: string;
  tenantName: string;
  userName: string;
  nickName: string;
  userType: string;
  email: string;
  phonenumber: string;
  avatar: string;
  status: string;
  loginIp: string;
  loginDate: string;
  remark: any;
  createTime: string;
  roles: IRoles[];
  roleIds: any;
  otpSecret: string;
  otpUrl: string;
  optSecretStatus: number;
  merchantIds: any;
}

export interface MerchantRow {
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
  tenantId: string;
  merchantId: string;
  merchantName: string;
  logo: string;
  logoUrl: string;
  timezone: string;
  contactId: string;
  contactInfo: IContactInfo;
  countryCode: string;
  status: string;
  remark: any;
}
