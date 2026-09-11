<script lang="ts" setup>
import { computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationLoginExpiredModal } from '@vben/common-ui';
import { useWatermark } from '@vben/hooks';
import { UserOutlined } from '@vben/icons';
import {
  BasicLayout,
  LockScreen,
  Notification,
  UserDropdown,
} from '@vben/layouts';
import { preferences } from '@vben/preferences';
import { useAccessStore, useUserStore } from '@vben/stores';

import {
  AssistantSupport,
  useMerchantPortalAssistantHost,
} from '#/components/assistant-support';
import { EnvironmentSwitcher } from '#/components/environment-switcher';
import { TenantToggle } from '#/components/tenant-toggle';
import { $t } from '#/locales';
import { resetRoutes } from '#/router';
import { useAuthStore, useNotifyStore } from '#/store';
import { useDictStore } from '#/store/dict';
import { useOnboardingStore } from '#/store/onboarding';
import { useTenantAndMerchantToggleStore } from '#/store/toggle';
import LoginForm from '#/views/_core/authentication/login.vue';

import ClinkLogo from './clink-logo.vue';

const userStore = useUserStore();
const authStore = useAuthStore();
const accessStore = useAccessStore();
const router = useRouter();
const { destroyWatermark, updateWatermark } = useWatermark();

const menus = computed(() => {
  const defaultMenus = [
    {
      handler: () => {
        router.push('/profile');
      },
      icon: UserOutlined,
      text: $t('ui.widgets.profile'),
    },
  ];
  return defaultMenus;
});

const avatar = computed(() => {
  return userStore.userInfo?.avatar || preferences.app.defaultAvatar;
});
const { assistantEnabled, assistantIdentityKey, assistantSuspended } =
  useMerchantPortalAssistantHost();

async function handleLogout() {
  /**
   * 主动登出不需要带跳转地址
   */
  await authStore.logout(false);
  resetRoutes();
}

const notifyStore = useNotifyStore();
onMounted(() => notifyStore.startListeningMessage());

function handleViewAll() {
  // message.warning('暂未开放');
}
watch(
  () => preferences.app.watermark,
  async (enable) => {
    if (enable) {
      await updateWatermark({
        content: `${userStore.userInfo?.username} - ${userStore.userInfo?.realName}`,
      });
    } else {
      destroyWatermark();
    }
  },
  {
    immediate: true,
  },
);

/**
 * 首次进入系统时 租户/商户默认选中
 */
const tenantAndMerchantToggleStore = useTenantAndMerchantToggleStore();
onMounted(() => {
  tenantAndMerchantToggleStore.initSelected();
});

/**
 * 切换语言 清空字典缓存 让字典重新加载(多语言)
 */
const dictStore = useDictStore();
watch(
  () => preferences.app.locale,
  (locale) => {
    console.log('locale change. reset dictCache', locale);
    dictStore.resetCache();
  },
);

/**
 * 开户认证通过后恢复「系统设置」菜单：菜单在登录时一次性生成并缓存，settingsLocked 变 false
 * 不会自动重建。若生成时锁了（menuLockedAtGenerate）、现在已解锁，则整页重载让 access.ts
 * 按新状态重新生成菜单与路由；reload 后快照同步为 false，不再触发。
 * immediate：开户流程 /kyb 多为独立布局、跳变可能发生在本组件挂载之外，故挂载即检查一次。
 */
const onboardingStore = useOnboardingStore();
watch(
  () => onboardingStore.settingsLocked,
  (locked) => {
    if (onboardingStore.menuLockedAtGenerate && !locked) {
      window.location.reload();
    }
  },
  { immediate: true },
);
</script>

<template>
  <BasicLayout @clear-preferences-and-logout="handleLogout">
    <template #logo>
      <ClinkLogo />
    </template>
    <template #header-right-1>
      <TenantToggle />
    </template>
    <template #header-right-2>
      <EnvironmentSwitcher />
    </template>
    <template #user-dropdown>
      <UserDropdown
        :avatar
        :menus
        :text="userStore.userInfo?.realName"
        :description="userStore.userInfo?.email"
        tag-text=""
        @logout="handleLogout"
      />
    </template>
    <template #notification>
      <Notification
        :dot="notifyStore.showDot"
        :notifications="notifyStore.notifications"
        @clear="notifyStore.clearAllMessage"
        @make-all="notifyStore.setAllRead"
        @read="notifyStore.setRead"
        @view-all="handleViewAll"
      />
    </template>
    <template #extra>
      <AuthenticationLoginExpiredModal
        v-model:open="accessStore.loginExpired"
        :avatar
      >
        <LoginForm />
      </AuthenticationLoginExpiredModal>
    </template>
    <template #lock-screen>
      <LockScreen :avatar @to-login="handleLogout" />
    </template>
  </BasicLayout>
  <AssistantSupport
    v-if="assistantEnabled"
    entry-mode="floating"
    :identity-key="assistantIdentityKey"
    :suspended="assistantSuspended"
    surface="merchant"
  />
</template>
