export interface KmsInfo {
  id: number;
  name: string;
  type: string;
  version: string;
  publicKey?: string;
  kmsArn: string;
  description: string;
  extension: string;
  adminPermissions: string;
  userPermissions: string;
  servicePermissions: string;
  validFrom: string;
  validTo: string;
  status: string;
  keyPairGenerateFlag: number;
  createTime: string;
  createBy: string;
  updateTime?: any;
  updateBy: string;
}

export interface EncryptOrDecryptReqParams {
  keyName: string;
  keyVersion: string;
  data: string;
}
