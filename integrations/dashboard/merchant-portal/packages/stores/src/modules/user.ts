import { acceptHMRUpdate, defineStore } from 'pinia';

interface BasicUserInfo {
  [key: string]: any;
  /**
   * 头像
   */
  avatar: string;
  /**
   * 邮箱
   */
  email: string;
  /**
   * 用户权限
   */
  permissions: string[];
  /**
   * 用户昵称
   */
  realName: string;
  /**
   * 用户角色
   */
  roles: string[];
  /**
   * 角色类型
   * 0是平台角色，1是租户角色
   */
  roleTypes: ('platform' | 'tenant')[];
  /**
   * 用户id
   */
  userId: number | string;
  /**
   * 用户名
   */
  username: string;
}

interface AccessState {
  /**
   * 用户信息
   */
  userInfo: BasicUserInfo | null;
  /**
   * 用户角色
   */
  userRoles: string[];
  /**
   * 用户权限
   */
  userRoleTypes: ('platform' | 'tenant')[];
}

/**
 * @zh_CN 用户信息相关
 */
export const useUserStore = defineStore('core-user', {
  actions: {
    setUserInfo(userInfo: BasicUserInfo | null) {
      // 设置用户信息
      this.userInfo = userInfo;
      // 设置角色信息
      const roles = userInfo?.roles ?? [];
      this.setUserRoles(roles);
      this.setUserRoleTypes(userInfo?.roleTypes ?? []);
    },
    setUserRoles(roles: string[]) {
      this.userRoles = roles;
    },
    setUserRoleTypes(roleTypes: ('platform' | 'tenant')[]) {
      this.userRoleTypes = roleTypes;
    },
  },
  state: (): AccessState => ({
    userInfo: null,
    userRoles: [],
    userRoleTypes: [],
  }),
});

// 解决热更新问题
const hot = import.meta.hot;
if (hot) {
  hot.accept(acceptHMRUpdate(useUserStore, hot));
}
