import { requestClient } from '#/api/request';

export interface Role {
  dataScope: string;
  flag: boolean;
  roleId: number;
  roleKey: string;
  roleName: string;
  roleSort: number;
  status: string;
  /**
   * role type，0是平台角色，1是租户角色
   */
  roleType: string;
  superAdmin: boolean;
}

export interface User {
  avatar: string;
  createTime: string;
  deptId: number;
  deptName: string;
  email: string;
  loginDate: string;
  loginIp: string;
  nickName: string;
  phonenumber: string;
  remark: string;
  roles: Role[];
  sex: string;
  status: string;
  tenantId: string;
  userId: number;
  userName: string;
  userType: string;
}

/**
 * 顶栏环境跳转入口数据，随 getInfo 一起下发。
 * 是否展示/文案/目标地址/是否已同步全部由后端决定，前端只渲染。
 */
export interface EnvSwitch {
  /** 是否展示跳转按钮；false 必须隐藏（只看此字段判定，不要用 envSwitch == null）。 */
  show: boolean;
  /** 后端翻译好的按钮文案；前端已改用本地 i18n(按 synced 判方向)，此字段暂不消费。 */
  buttonText: string;
  /** 目标环境 Dashboard 地址，show=true 时非空。 */
  targetUrl: string;
  /**
   * 是否已同步到生产，仅 UAT→生产方向有意义；生产→沙盒方向为 null。
   * false 时点击需先触发同步接口再跳转。
   */
  synced: boolean | null;
}

export interface UserInfoResp {
  permissions: string[];
  roles: string[];
  user: User;
  /** 环境跳转入口；老版本/异常可能不下发，前端按「无则不展示」兜底。 */
  envSwitch?: EnvSwitch;
}

/**
 * 获取用户信息
 * 存在返回null的情况(401) 不会抛出异常 需要手动抛异常
 */
export async function getUserInfoApi() {
  return requestClient.get<null | UserInfoResp>('/platform/user/getInfo');
}
