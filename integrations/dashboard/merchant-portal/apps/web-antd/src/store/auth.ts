import type {
  LoginAndRegisterParams,
  ResetPasswordByEmailParams,
} from '@vben/common-ui';
import type { UserInfo } from '@vben/types';

import type { EnvSwitch, UserInfoResp } from '#/api';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { DEFAULT_HOME_PATH, LOGIN_PATH } from '@vben/constants';
import { resetAllStores, useAccessStore, useUserStore } from '@vben/stores';

import { notification } from 'ant-design-vue';
import { defineStore } from 'pinia';

import {
  doLogout,
  getUserInfoApi,
  loginApi,
  resetPwdByEmailApi,
  seeConnectionClose,
} from '#/api';
import { $t } from '#/locales';

import { useDictStore } from './dict';
import { useGlobalLoadingStore } from './loading';
import { useMultipleLoginsStore } from './multiple-logins';

type OnboardingStatus = 'DONE' | 'NEED_MERCHANT_NAME' | 'NEED_MFA';

export const useAuthStore = defineStore('auth', () => {
  const accessStore = useAccessStore();
  const userStore = useUserStore();
  const router = useRouter();

  const loginLoading = ref(false);
  const selfMerchantOnboardingChecked = ref(false);
  /** 顶栏环境跳转入口数据，随 getInfo 下发，无则不展示 */
  const envSwitch = ref<EnvSwitch | null>(null);

  function setSelfMerchantOnboardingChecked(checked: boolean) {
    selfMerchantOnboardingChecked.value = checked;
  }

  async function setupLoginState(
    token: string,
    onboardingStatus?: OnboardingStatus,
  ): Promise<{ needsMerchantName: boolean; userInfo: null | UserInfo }> {
    accessStore.setAccessToken(token);
    accessStore.setRefreshToken(token);

    if (onboardingStatus === 'NEED_MERCHANT_NAME') {
      setSelfMerchantOnboardingChecked(false);
      await router.push('/auth/merchant-name');
      return { needsMerchantName: true, userInfo: null };
    }

    setSelfMerchantOnboardingChecked(true);
    const userInfo = await fetchUserInfo();
    userStore.setUserInfo(userInfo);
    accessStore.setAccessCodes(userInfo.permissions);
    return { needsMerchantName: false, userInfo };
  }

  /**
   * 异步处理登录操作
   * Asynchronously handle the login process
   * @param params 登录表单数据
   */
  async function authLogin(
    params: LoginAndRegisterParams,
    onSuccess?: (otpUrl?: string, bind?: boolean) => Promise<void> | void,
  ) {
    // 异步处理用户登录操作并获取 accessToken
    let userInfo: null | UserInfo = null;
    try {
      loginLoading.value = true;
      const result = await loginApi(params);

      if (result.access_token) {
        const loginState = await setupLoginState(
          result.access_token,
          result.onboardingStatus,
        );
        userInfo = loginState.userInfo;

        if (loginState.needsMerchantName) {
          return { userInfo };
        }

        if (accessStore.loginExpired) {
          accessStore.setLoginExpired(false);
        } else if (onSuccess) {
          await onSuccess?.();
        } else {
          await router.push(DEFAULT_HOME_PATH);
        }

        if (userInfo?.realName) {
          notification.success({
            description: `${$t('authentication.loginSuccessDesc')}: ${userInfo?.realName}`,
            duration: 3,
            message: $t('authentication.loginSuccess'),
          });
        }
        const multiple = useMultipleLoginsStore();
        multiple.sendMultipleLoginsMessage();
        // 这里的代码是外包写的  不是我写的!!
      } else if (result.optSecretStatus === 1) {
        await onSuccess?.('1', true);
      } else if (result.otpUrl) {
        await onSuccess?.(result.otpUrl, false);
      }
    } finally {
      loginLoading.value = false;
    }

    return {
      userInfo,
    };
  }

  /**
   * 自助商户注册成功后的「注册即登录」处理：注册接口已直接下发 access_token，
   * 这里存登录态并按 onboardingStatus 分流，免去用户再走一次带验证码（altcha）的登录。
   * 与 authLogin 拿到 token 后的分流口径保持一致；无 token 时返回 false 由调用方回退到登录页。
   * @param result 注册接口返回（含 access_token / onboardingStatus）
   * @returns 是否已建立登录态并完成分流跳转
   */
  async function afterSelfRegister(result: {
    access_token?: string;
    onboardingStatus?: OnboardingStatus;
  }): Promise<boolean> {
    const token = result.access_token;
    // 后端未下发 token：无法建立登录态，交回调用方走登录页兜底
    if (!token) {
      return false;
    }
    const loginState = await setupLoginState(token, result.onboardingStatus);
    if (loginState.needsMerchantName) {
      return true;
    }

    await router.push(DEFAULT_HOME_PATH);
    return true;
  }

  const loadingStore = useGlobalLoadingStore();
  async function logout(redirect: boolean = true) {
    try {
      loadingStore.globalLoading = true;
      await seeConnectionClose();
      await doLogout();
    } catch (error) {
      console.error(error);
    } finally {
      loadingStore.globalLoading = false;
      resetAllStores();
      setSelfMerchantOnboardingChecked(false);
      accessStore.setLoginExpired(false);

      // 回登陆页带上当前路由地址
      await router.replace({
        path: LOGIN_PATH,
        query: redirect
          ? {
              redirect: encodeURIComponent(router.currentRoute.value.fullPath),
            }
          : {},
      });
    }
  }

  async function fetchUserInfo() {
    const backUserInfo = await getUserInfoApi();
    /**
     * 登录超时的情况
     */
    if (!backUserInfo) {
      throw new Error('获取用户信息失败.');
    }
    const { envSwitch: envSwitchResp, permissions = [], roles = [], user } =
      backUserInfo;
    // 环境跳转入口数据：后端不下发则置空兜底，组件按「无则不展示」处理
    envSwitch.value = envSwitchResp ?? null;

    /**
     * 转换角色类型
     * @param roles 角色list
     * @returns 集合
     */
    function transformRoleType(roles: UserInfoResp['user']['roles']) {
      const roleTypeSet = new Set<'platform' | 'tenant'>();
      roles?.forEach((role) => {
        const { roleType } = role;
        switch (roleType) {
          case '0': {
            roleTypeSet.add('platform');
            break;
          }
          case '1': {
            roleTypeSet.add('tenant');
            break;
          }
        }
      });
      return [...roleTypeSet];
    }

    /**
     * 从后台user -> vben user转换
     */
    const userInfo: UserInfo = {
      avatar: user.avatar ?? '',
      permissions,
      realName: user.nickName,
      roles,
      userId: user.userId,
      username: user.userName,
      email: user.email,
      roleTypes: transformRoleType(user.roles),
    };

    userStore.setUserInfo(userInfo);
    // 调用getInfo接口也需要设置按钮权限
    const accessStore = useAccessStore();
    accessStore.setAccessCodes(permissions);
    /**
     * 需要重新加载字典
     * 比如退出登录切换到其他租户
     */
    const dictStore = useDictStore();
    dictStore.resetCache();
    return userInfo;
  }

  async function resetPwdByEmail(
    params: ResetPasswordByEmailParams,
    onSuccess?: () => Promise<void> | void,
  ) {
    try {
      loginLoading.value = true;
      await resetPwdByEmailApi(params);
      if (accessStore.accessToken) {
        await logout(false);
      }
      await onSuccess?.();
      await router.push(LOGIN_PATH);
    } finally {
      loginLoading.value = false;
    }
  }

  function $reset() {
    loginLoading.value = false;
    selfMerchantOnboardingChecked.value = false;
    envSwitch.value = null;
  }

  return {
    $reset,
    afterSelfRegister,
    authLogin,
    envSwitch,
    fetchUserInfo,
    loginLoading,
    selfMerchantOnboardingChecked,
    setSelfMerchantOnboardingChecked,
    resetPwdByEmail,
    logout,
  };
});
