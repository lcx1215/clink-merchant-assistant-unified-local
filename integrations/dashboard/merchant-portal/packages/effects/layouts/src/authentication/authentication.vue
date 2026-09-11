<script setup lang="ts">
import type { ToolbarType } from './types';

import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { $t } from '@vben/locales';
import { preferences, usePreferences } from '@vben/preferences';
import { cn } from '@vben/utils';

import { Copyright } from '../basic/copyright';
import AuthenticationFormView from './form.vue';
import loginDashboardPng from './icons/login-dashboard.png';
import Toolbar from './toolbar.vue';

interface Props {
  appName?: string;
  logo?: string;
  pageTitle?: string;
  pageDescription?: string;
  sloganImage?: string;
  toolbar?: boolean;
  copyright?: boolean;
  toolbarList?: ToolbarType[];
  clickLogo?: () => void;
}

withDefaults(defineProps<Props>(), {
  appName: '',
  copyright: true,
  logo: '',
  pageDescription: '',
  pageTitle: '',
  sloganImage: '',
  toolbar: true,
  toolbarList: () => ['color', 'language', 'layout', 'theme'],
  clickLogo: () => {},
});

const { authPanelCenter, authPanelLeft, authPanelRight, isDark } =
  usePreferences();
const route = useRoute();
const isRegisterPage = computed(() => route.path === '/auth/register');
</script>

<template>
  <div
    :class="[isDark]"
    class="flex min-h-full flex-1 select-none overflow-x-hidden"
  >
    <template v-if="toolbar">
      <slot name="toolbar">
        <Toolbar :toolbar-list="toolbarList" />
      </slot>
    </template>
    <!-- 左侧认证面板 -->
    <AuthenticationFormView
      v-if="authPanelLeft"
      class="min-h-full w-2/5 flex-1"
      transition-name="slide-left"
    >
      <template v-if="copyright" #copyright>
        <slot name="copyright">
          <Copyright
            v-if="preferences.copyright.enable"
            v-bind="preferences.copyright"
          />
        </slot>
      </template>
    </AuthenticationFormView>

    <!-- 头部 Logo 和应用名称 -->
    <div
      v-if="logo || appName"
      class="absolute left-0 top-0 z-10 flex flex-1"
      @click="clickLogo"
    >
      <div
        class="text-foreground lg:text-foreground ml-10 mt-10 flex flex-1 items-center sm:left-6 sm:top-6"
      >
        <img
          v-if="logo"
          :alt="appName"
          :src="logo"
          class="mr-2 h-[35px] w-[96px]"
        />
        <!-- 不需要appName -->
        <!-- <p v-if="appName" class="m-0 text-xl font-medium">
          {{ appName }}
        </p> -->
      </div>
    </div>

    <!-- 系统介绍 -->
    <div
      v-if="!authPanelCenter"
      :class="cn('relative hidden w-[40%] lg:block')"
    >
      <div class="absolute inset-0 h-full w-full dark:bg-[#070709]">
        <div class="login-background absolute inset-0"></div>
        <div class="flex-col-center -enter-x h-full">
          <div v-if="isRegisterPage" class="register-hero">
            <div class="register-hero-headline">
              <span class="-enter-x">
                {{ $t('authentication.selfMerchantRegisterHeroTitleLine1') }}
              </span>
              <span class="-enter-x !duration-500">
                {{ $t('authentication.selfMerchantRegisterHeroTitleLine2') }}
              </span>
            </div>
            <div class="register-hero-mock">
              <div class="register-hero-mock-bar">
                <span></span>
                <span></span>
                <span></span>
              </div>
              <div class="register-hero-mock-body">
                <div class="register-hero-mock-side"></div>
                <div class="register-hero-mock-content">
                  <div class="register-hero-mock-card">
                    <div class="bar wide"></div>
                    <div class="bar narrow-left"></div>
                    <div class="chart"></div>
                  </div>
                  <div class="register-hero-mock-card">
                    <div class="bar wide"></div>
                    <div class="bar narrow-right"></div>
                    <div class="chart"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <template v-else>
            <div
              :class="cn('mb-[42px] flex flex-col', 'text-center')"
              :style="{ fontWeight: 900 }"
            >
              <span class="-enter-x text-[2vw] leading-[3vw]">
                Scale Globally,
              </span>
              <span class="-enter-x text-[2vw] leading-[3vw] !duration-500">
                Bill Locally,
              </span>
              <span class="-enter-x text-[2vw] leading-[3vw] !duration-700">
                Integrate Instantly.
              </span>
            </div>
            <img
              :src="loginDashboardPng"
              :class="cn('w-[36vw]', 'pointer-events-none select-none')"
              :style="{ aspectRatio: 'auto' }"
            />
          </template>
          <!-- <div class="text-1xl text-foreground mt-6 font-sans lg:text-2xl">
            {{ pageTitle }}
          </div>
          <div class="dark:text-muted-foreground mt-2">
            {{ pageDescription }}
          </div> -->
        </div>
      </div>
    </div>

    <!-- 中心认证面板 -->
    <div v-if="authPanelCenter" class="flex-center relative w-full">
      <div class="login-background absolute inset-0"></div>
      <AuthenticationFormView
        class="md:bg-background shadow-primary/5 shadow-float w-full rounded-[8px] pb-20 md:w-2/3 lg:w-1/2 xl:w-[42%]"
      >
        <template v-if="copyright" #copyright>
          <slot name="copyright">
            <Copyright
              v-if="preferences.copyright.enable"
              v-bind="preferences.copyright"
            />
          </slot>
        </template>
      </AuthenticationFormView>
    </div>

    <!-- 右侧认证面板 -->
    <AuthenticationFormView v-if="authPanelRight" class="min-h-full !flex-1">
      <template v-if="false" #copyright>
        <slot name="copyright">
          <Copyright
            v-if="preferences.copyright.enable"
            v-bind="preferences.copyright"
          />
        </slot>
      </template>
    </AuthenticationFormView>
  </div>
</template>

<style scoped>
.login-background {
  background:
    /* 顶层：带透明度的橙色径向渐变 */
    radial-gradient(
      133.75% 28.15% at 112.33% 5.79%,
      rgb(255 126 66 / 30%) 0%,
      rgb(255 126 66 / 0%) 83.65%
    ),
    /* 中层：橙色线性渐变 */
    linear-gradient(
        190.16deg,
        rgb(255 126 66 / 0%) 48.3%,
        rgb(255 126 66 / 60%) 99%
      ),
    /* 底层：白色线性渐变作为基底 */ linear-gradient(0deg, #fff, #fff);

  /* filter: blur(100px); */
}

.register-hero {
  width: min(88%, 760px);
  color: #1a1a1a;
}

.register-hero-headline {
  display: flex;
  flex-direction: column;
  margin-top: 140px;
  font-size: clamp(32px, 3vw, 44px);
  font-weight: 700;
  line-height: 1.25;
}

.register-hero-mock {
  margin-top: 56px;
  overflow: hidden;
  border-radius: 12px;
  box-shadow: 0 30px 60px rgb(0 0 0 / 12%);
  transform: perspective(1200px) rotateX(4deg);
}

.register-hero-mock-bar {
  display: flex;
  gap: 6px;
  padding: 8px 12px;
  background: #2a2d3a;
}

.register-hero-mock-bar span {
  width: 10px;
  height: 10px;
  background: #ff5f57;
  border-radius: 50%;
}

.register-hero-mock-bar span:nth-child(2) {
  background: #febc2e;
}

.register-hero-mock-bar span:nth-child(3) {
  background: #28c840;
}

.register-hero-mock-body {
  display: flex;
  height: 220px;
  background: #fff;
}

.register-hero-mock-side {
  width: 100px;
  background: #1f2230;
}

.register-hero-mock-content {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 18px;
}

.register-hero-mock-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  background: linear-gradient(180deg, #fff 0%, #fafafa 100%);
  border: 1px solid #eee;
  border-radius: 6px;
}

.register-hero-mock-card .bar {
  height: 6px;
  background: #eee;
  border-radius: 3px;
}

.register-hero-mock-card .wide {
  width: 70%;
}

.register-hero-mock-card .narrow-left {
  width: 50%;
}

.register-hero-mock-card .narrow-right {
  width: 35%;
}

.register-hero-mock-card .chart {
  height: 40px;
  margin-top: auto;
  background: linear-gradient(180deg, rgb(245 121 58 / 20%), transparent);
  border-top: 2px solid #f5793a;
  border-radius: 2px;
}

/* 暗色模式下的背景与模糊效果 */
.dark .login-background {
  background: linear-gradient(
    154deg,
    #07070915 30%,
    hsl(var(--primary) / 20%) 48%,
    #07070915 64%
  );
  filter: blur(100px);
}
</style>
