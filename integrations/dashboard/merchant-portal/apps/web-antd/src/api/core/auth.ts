import type { GrantType, ResetPasswordByEmailParams } from '@vben/common-ui';

import { useAppConfig } from '@vben/hooks';

import { requestClient } from '#/api/request';

const { clientId, sseEnable } = useAppConfig(
  import.meta.env,
  import.meta.env.PROD,
);

export namespace AuthApi {
  /**
   * @description: 所有登录类型都需要用到的
   * @param clientId 客户端ID 这里为必填项 但是在loginApi内部处理了 所以为可选
   * @param grantType 授权/登录类型
   * @param tenantId 租户id
   */
  export interface BaseLoginParams {
    clientId?: string;
    grantType: GrantType;
    tenantId: string;
  }

  /**
   * @description: oauth登录需要用到的参数
   * @param socialCode 第三方参数
   * @param socialState 第三方参数
   * @param source 与后端的 justauth.type.xxx的回调地址的source对应
   */
  export interface OAuthLoginParams extends BaseLoginParams {
    socialCode: string;
    socialState: string;
    source: string;
  }

  /**
   * @description: 验证码登录需要用到的参数
   * @param code 验证码 可选(未开启验证码情况)
   * @param uuid 验证码ID 可选(未开启验证码情况)
   * @param username 用户名
   * @param password 密码
   */
  export interface SimpleLoginParams extends BaseLoginParams {
    code?: string;
    uuid?: string;
    username: string;
    password: string;
  }

  export type LoginParams = OAuthLoginParams | SimpleLoginParams;

  // /** 登录接口参数 */
  // export interface LoginParams {
  //   code?: string;
  //   grantType: string;
  //   password: string;
  //   tenantId: string;
  //   username: string;
  //   uuid?: string;
  // }

  /** 登录接口返回值 */
  export interface LoginResult {
    access_token: string;
    client_id: string;
    expire_in: number;
    onboardingStatus?: 'DONE' | 'NEED_MERCHANT_NAME' | 'NEED_MFA';
    otpUrl: string;
    optSecretStatus: number;
  }

  export interface RefreshTokenResult {
    data: string;
    status: number;
  }
}

/**
 * 登录
 */
export async function loginApi(data: AuthApi.LoginParams) {
  return requestClient.post<AuthApi.LoginResult>(
    '/auth/login',
    { ...data, clientId },
    {
      encrypt: true,
    },
  );
}

/**
 * 重置密码页 邮件重置
 * @returns void
 */
export async function resetPwdByEmailApi(data: ResetPasswordByEmailParams) {
  return requestClient.postWithMsg<AuthApi.LoginResult>(
    '/auth/resetPwdByEmail',
    { ...data, clientId },
    {
      encrypt: true,
    },
  );
}

/**
 * 用户登出
 * @returns void
 */
export function doLogout() {
  return requestClient.post<void>('/auth/logout');
}

/**
 * 关闭sse连接
 * @returns void
 */
export function seeConnectionClose() {
  /**
   * 未开启sse 不需要处理
   */
  if (!sseEnable) {
    return;
  }
  return requestClient.get<void>('/resource/sse/close');
}

/**
 * @param companyName 租户/公司名称
 * @param domain 绑定域名(不带http(s)://) 可选
 * @param tenantId 租户id
 */
export interface TenantOption {
  name: string;
  domain?: string;
  tenantId: string;
}

/**
 * @param voList 租户列表
 */
export interface TenantResp {
  voList: TenantOption[];
}

/**
 * 获取租户列表 下拉框使用
 */
export function tenantList() {
  return requestClient.get<TenantResp>('/auth/tenant/list');
}

/**
 * vben的 先不删除
 * @returns string[]
 */
export async function getAccessCodesApi() {
  return requestClient.get<string[]>('/auth/codes');
}

/**
 * 绑定第三方账号
 * @param source 绑定的来源
 * @returns 跳转url
 */
export function authBinding(source: string, tenantId: string) {
  return requestClient.get<string>(`/auth/binding/${source}`, {
    params: {
      domain: window.location.host,
      tenantId,
    },
  });
}

/**
 * 取消绑定
 * @param id id
 */
export function authUnbinding(id: string) {
  return requestClient.deleteWithMsg<void>(`/auth/unlock/${id}`);
}

/**
 * oauth授权回调
 * @param data oauth授权
 * @returns void
 */
export function authCallback(data: AuthApi.OAuthLoginParams) {
  return requestClient.post<void>('/auth/social/callback', data);
}

/**
 * 发送重置密码邮件(登录页同级)
 * @param email 邮箱
 * @param successMsg 是否需要success信息
 * @returns void
 */
export function sendResetPasswordEmail(email: string, successMsg?: boolean) {
  return requestClient.postWithMsg(
    '/auth/sendResetLink',
    { email },
    { successMessageMode: successMsg ? 'message' : 'none' },
  );
}

/**
 * 发送重置邮件 管理员使用
 * @param userId 用户ID
 * @returns VOID
 */
export function sendResetPwdEmailByUserId(userId: string) {
  return requestClient.postWithMsg('/auth/sendResetLinkByUserId', { userId });
}

/**
 * 检测重置邮件的token是否有效
 * @param token 重置邮件的token
 * @returns void
 */
export function checkResetEmailToken(token: string) {
  return requestClient.post('/auth/checkResetLink', token, {
    headers: { 'Content-Type': 'text/plain' },
    errorMessageMode: 'none',
  });
}

export interface SelfMerchantRegisterParams {
  inviteCode: string;
  email: string;
  password: string;
}

export interface SelfMerchantOnboardingResult {
  userId: string;
  tenantId: string;
  merchantId?: string;
  onboardingStatus?: 'DONE' | 'NEED_MERCHANT_NAME' | 'NEED_MFA';
  /** 注册成功后后端直接下发登录态 token（注册即登录，免二次登录） */
  access_token?: string;
  /** token 有效期（秒）。NEED_MERCHANT_NAME 走完善资料流程的登录态完整性校验用 */
  expire_in?: number;
  /** 客户端 ID。NEED_MERCHANT_NAME 走完善资料流程的登录态完整性校验用 */
  client_id?: string;
  /** One-Time Password 秘钥绑定链接。需要 MFA 且未绑定时返回。 */
  otpUrl?: string;
  /** 秘钥绑定状态：0/空-未绑定，1-已绑定。 */
  optSecretStatus?: number;
}

export function selfMerchantRegisterApi(data: SelfMerchantRegisterParams) {
  // clientId 与 loginApi 同口径在 api 层统一注入：后端凭此在注册成功后直接
  // 下发登录态 token（注册即登录），调用方无需关心。
  return requestClient.post<SelfMerchantOnboardingResult>(
    '/auth/self-merchant/register',
    { ...data, clientId },
    { encrypt: true },
  );
}

export function selfMerchantOnboardingApi() {
  return requestClient.get<null | SelfMerchantOnboardingResult>(
    '/platform/merchant/self-onboarding',
  );
}

export function completeSelfMerchantNameApi(
  merchantName: string,
  website: string,
) {
  return requestClient.postWithMsg<SelfMerchantOnboardingResult>(
    '/platform/merchant/self-onboarding/merchant-name',
    { merchantName, website },
  );
}
