import type { Router } from 'vue-router';

import { DEFAULT_HOME_PATH, LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';
import { useAccessStore, useUserStore } from '@vben/stores';
import { startProgress, stopProgress } from '@vben/utils';

import { selfMerchantOnboardingApi } from '#/api';
import { accessRoutes, coreRouteNames } from '#/router/routes';
import { useAuthStore } from '#/store';
import { useOnboardingStore } from '#/store/onboarding';

import { generateAccess } from './access';

/**
 * 通用守卫配置
 * @param router
 */
function setupCommonGuard(router: Router) {
  // 记录已经加载的页面
  const loadedPaths = new Set<string>();

  router.beforeEach(async (to) => {
    to.meta.loaded = loadedPaths.has(to.path);

    // 页面加载进度条
    if (!to.meta.loaded && preferences.transition.progress) {
      startProgress();
    }
    return true;
  });

  router.afterEach((to) => {
    // 记录页面是否加载,如果已经加载，后续的页面切换动画等效果不在重复执行

    loadedPaths.add(to.path);

    // 关闭页面加载进度条
    if (preferences.transition.progress) {
      stopProgress();
    }
  });
}

/**
 * 权限访问守卫配置
 * @param router
 */
function setupAccessGuard(router: Router) {
  router.beforeEach(async (to, from) => {
    const accessStore = useAccessStore();
    const userStore = useUserStore();
    const authStore = useAuthStore();

    // 基本路由，这些路由不需要进入权限拦截
    if (coreRouteNames.includes(to.name as string)) {
      // /kyb 是核心路由（全屏、不走 BasicLayout）但仍需登录：无 token 时先跳登录，
      // 否则向导 onMounted 的拉取用户/商户/草稿等鉴权请求会整片 401、留下破壳页面。
      if (to.path === '/kyb' && !accessStore.accessToken) {
        return {
          path: LOGIN_PATH,
          query: { redirect: encodeURIComponent(to.fullPath) },
          replace: true,
        };
      }
      if (to.path === '/auth/merchant-name' && !accessStore.accessToken) {
        return {
          path: LOGIN_PATH,
          replace: true,
        };
      }
      if (to.path === LOGIN_PATH && accessStore.accessToken) {
        return decodeURIComponent(
          (to.query?.redirect as string) ||
            userStore.userInfo?.homePath ||
            DEFAULT_HOME_PATH,
        );
      }
      return true;
    }

    // accessToken 检查
    if (!accessStore.accessToken) {
      // 明确声明忽略权限访问权限，则可以访问
      if (to.meta.ignoreAccess) {
        return true;
      }

      // 没有访问权限，跳转登录页面
      if (to.fullPath !== LOGIN_PATH) {
        return {
          path: LOGIN_PATH,
          // 如不需要，直接删除 query
          query:
            to.fullPath === DEFAULT_HOME_PATH
              ? {}
              : { redirect: encodeURIComponent(to.fullPath) },
          // 携带当前跳转的页面，登录后重新跳转该页面
          replace: true,
        };
      }
      return to;
    }

    if (
      to.path !== '/auth/merchant-name' &&
      !authStore.selfMerchantOnboardingChecked
    ) {
      const onboarding = await selfMerchantOnboardingApi();
      if (onboarding?.onboardingStatus === 'NEED_MFA') {
        await authStore.logout(false);
        return {
          path: LOGIN_PATH,
          replace: true,
        };
      }
      if (onboarding?.onboardingStatus === 'NEED_MERCHANT_NAME') {
        return {
          path: '/auth/merchant-name',
          replace: true,
        };
      }
      authStore.setSelfMerchantOnboardingChecked(true);
    }

    // 上线指引门禁：邀请码引导用户在「开户认证」(KYB 或 KYC+Sumsub) 通过前，「系统设置」(/settings) 不可达。
    // 菜单与动态路由已在生成期（access.ts）剔除，这里对直达 URL 做兜底重定向，避免落到 404。
    // settingsLocked 在引导未加载 / 非邀请码用户 / 接口失败时为 false，不会误拦。
    const onboardingStore = useOnboardingStore();
    const isSettingsPath = (path: string) =>
      path === '/settings' || path.startsWith('/settings/');
    if (onboardingStore.settingsLocked && isSettingsPath(to.path)) {
      return {
        path: userStore.userInfo?.homePath || DEFAULT_HOME_PATH,
        replace: true,
      };
    }

    // 是否已经生成过动态路由
    if (accessStore.isAccessChecked) {
      return true;
    }

    // 生成路由表
    // 当前登录用户拥有的角色标识列表
    const userInfo = userStore.userInfo || (await authStore.fetchUserInfo());
    const userRoles = userInfo.roles ?? [];

    // 生成菜单和路由
    const { accessibleMenus, accessibleRoutes } = await generateAccess({
      roles: userRoles,
      router,
      // 则会在菜单中显示，但是访问会被重定向到403
      routes: accessRoutes,
    });

    // 保存菜单信息和路由信息
    accessStore.setAccessMenus(accessibleMenus);
    accessStore.setAccessRoutes(accessibleRoutes);
    accessStore.setIsAccessChecked(true);

    // generateAccess 内已 refreshGuide 并按 settingsLocked 剔除 /settings 路由。首次直达 /settings 时，
    // 上面那道兜底重定向跑在生成之前、guide 未加载（isSimple/showGuide 默认 false）故 settingsLocked=false
    // 漏判；此处 guide 已就绪，再兜一次，避免简易 / 邀请码商户直达 /settings 落到已被剔除的路由（404）。
    if (onboardingStore.settingsLocked && isSettingsPath(to.path)) {
      return {
        path: userStore.userInfo?.homePath || DEFAULT_HOME_PATH,
        replace: true,
      };
    }

    const redirectPath = (from.query.redirect ??
      (to.path === DEFAULT_HOME_PATH
        ? userInfo.homePath || DEFAULT_HOME_PATH
        : to.fullPath)) as string;

    return {
      ...router.resolve(decodeURIComponent(redirectPath)),
      replace: true,
    };
  });
}

/**
 * 项目守卫配置
 * @param router
 */
function createRouterGuard(router: Router) {
  /** 通用 */
  setupCommonGuard(router);
  /** 权限访问 */
  setupAccessGuard(router);
}

export { createRouterGuard };
