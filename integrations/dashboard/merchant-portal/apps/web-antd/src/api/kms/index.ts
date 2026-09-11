import type { PageQuery } from '../common';
import type { EncryptOrDecryptReqParams, KmsInfo } from './model';

import { requestClient } from '../request';

/**
 * 查询密钥列表
 * @param params 参数
 * @returns 列表
 */
export function kmsList(params: PageQuery) {
  return requestClient.get('/kms/list', { params });
}

/**
 * 查询详情
 * @param id id
 * @returns info
 */
export function kmsInfo(id: string) {
  return requestClient.get<KmsInfo>(`/kms/${id}`);
}

/**
 * 新增密钥
 * @param data 参数
 * @returns void
 */
export function kmsAdd(data: any) {
  return requestClient.postWithMsg<void>('/kms', data);
}

/**
 * 修改密钥
 * @param data data
 * @returns void
 */
export function kmsUpdate(data: any) {
  return requestClient.putWithMsg<void>('/kms/edit', data);
}

export function kmsGetAllUserIds() {
  return requestClient.get<
    { email: string; nickName: string; userId: string }[]
  >('/platform/user/getAllUserIds');
}

/**
 * 生成密钥接口（不保存到数据库）
 * @param type 类型
 * @returns key v
 */
export function kmsGenerateKey(type: string) {
  return requestClient.get<Record<string, string>>(`/kms/create/${type}`);
}

/**
 * 加密
 * @param data data
 * @returns data
 */
export function kmsEncrypt(data: EncryptOrDecryptReqParams) {
  return requestClient.postWithMsg<string>('/kms/encrypt', data);
}

/**
 * 使用盐值对卡号进行hash
 * @param value 盐值
 * @returns string
 */
export function kmsEncryptWithSalt(value: string) {
  return requestClient.post<string>(`/kms/hash`, { value });
}

/**
 * 解密
 * @param data data
 * @returns data
 */
export function kmsDecrypt(data: EncryptOrDecryptReqParams) {
  return requestClient.postWithMsg<string>('/kms/decrypt', data);
}
