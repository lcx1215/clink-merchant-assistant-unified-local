<script setup lang="ts">
import type { ThemeConfig } from './api';

import { onMounted, reactive, ref } from 'vue';

import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import {
  Button,
  Form,
  FormItem,
  Modal,
  Popover,
  Skeleton,
  Slider,
  Switch,
} from 'ant-design-vue';
import { ColorPicker } from 'vue3-colorpicker';

import {
  getMerchantThemeConfig,
  resetMerchantThemeConfig,
  updateMerchantThemeConfig,
} from './api';
import ThemePreview from './theme-preview.vue';

import 'vue3-colorpicker/style.css';

defineProps<{ merchantId: string }>();

const DEFAULT_THEME = {
  themeColor: '#FF9472',
  globalRadius: 8,
  cardRadius: 6,
  textColor: '#1A1A1A',
  pageBackground: '#FFFFFF',
  useCustomButtonStyle: false,
  buttonBackground: '#FF9472',
  buttonTextColor: '#FFFFFF',
};

const formState = reactive({ ...DEFAULT_THEME });
const isDefaultConfig = ref(true);
const initialized = ref(false);
const loading = ref(false);

function applyConfig(config: ThemeConfig) {
  formState.themeColor = config.primaryColor;
  formState.globalRadius = config.globalBorderRadius;
  formState.cardRadius = config.cardBorderRadius;
  formState.textColor = config.textColor ?? DEFAULT_THEME.textColor;
  formState.pageBackground =
    config.pageBackground ?? DEFAULT_THEME.pageBackground;
  formState.useCustomButtonStyle =
    config.useCustomButtonStyle ?? DEFAULT_THEME.useCustomButtonStyle;
  formState.buttonBackground =
    config.buttonBackground ?? DEFAULT_THEME.buttonBackground;
  formState.buttonTextColor =
    config.buttonTextColor ?? DEFAULT_THEME.buttonTextColor;
  isDefaultConfig.value = config.isDefaultConfig;
}

onMounted(async () => {
  try {
    const config = await getMerchantThemeConfig();
    applyConfig(config);
  } finally {
    initialized.value = true;
  }
});

async function handleSave() {
  loading.value = true;
  try {
    const config = await updateMerchantThemeConfig({
      primaryColor: formState.themeColor,
      globalBorderRadius: formState.globalRadius,
      cardBorderRadius: formState.cardRadius,
      textColor: formState.textColor,
      pageBackground: formState.pageBackground,
      useCustomButtonStyle: formState.useCustomButtonStyle,
      buttonBackground: formState.useCustomButtonStyle
        ? formState.buttonBackground
        : null,
      buttonTextColor: formState.useCustomButtonStyle
        ? formState.buttonTextColor
        : null,
    });
    applyConfig(config);
  } finally {
    loading.value = false;
  }
}

function handleReset() {
  Modal.confirm({
    title: $t('merchant.theme.resetConfirmTitle'),
    content: $t('merchant.theme.resetConfirmContent'),
    async onOk() {
      const config = await resetMerchantThemeConfig();
      applyConfig(config);
    },
  });
}
</script>

<template>
  <div class="mb-10 flex gap-8">
    <!-- 左侧表单 -->
    <div class="w-[360px] shrink-0">
      <div
        class="rounded-[12px] border border-zinc-200 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)]"
      >
        <!-- 头部 -->
        <div class="border-b border-zinc-100 px-6 py-5">
          <h3 class="text-[16px] font-semibold tracking-tight text-zinc-900">
            {{ $t('settings.merchant.setting.tabs.themeSetting') }}
          </h3>
          <p class="mt-1 text-[13px] leading-relaxed text-zinc-400">
            {{ $t('merchant.theme.description') }}
          </p>
        </div>

        <!-- 骨架屏 -->
        <template v-if="!initialized">
          <div class="px-6 py-5">
            <Skeleton active :paragraph="{ rows: 6 }" />
          </div>
        </template>

        <!-- 表单内容 -->
        <template v-else>
          <div class="px-6 py-5">
            <Form :model="formState" layout="vertical">
              <!-- 主题色 -->
              <FormItem
                :extra="$t('merchant.theme.extra.themeColor')"
                :label="$t('merchant.theme.form.themeColor')"
              >
                <Popover
                  trigger="click"
                  :get-popup-container="getPopupContainer"
                >
                  <template #content>
                    <ColorPicker
                      :is-widget="true"
                      disable-alpha
                      format="hex"
                      v-model:pure-color="formState.themeColor"
                      disable-history
                    />
                  </template>
                  <div
                    class="group flex w-fit cursor-pointer items-center gap-3 rounded-[8px] border border-zinc-200 px-3 py-2 transition-all hover:border-zinc-300 hover:shadow-sm active:scale-[0.98]"
                  >
                    <div
                      class="h-[28px] w-[28px] rounded-[6px] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                      :style="{ background: formState.themeColor }"
                    ></div>
                    <span class="font-mono text-[13px] text-zinc-600">
                      {{ formState.themeColor }}
                    </span>
                  </div>
                </Popover>
              </FormItem>

              <!-- 全局圆角 -->
              <FormItem
                :extra="$t('merchant.theme.extra.globalRadius')"
                :label="$t('merchant.theme.form.globalRadius')"
              >
                <div class="flex items-center gap-4">
                  <Slider
                    v-model:value="formState.globalRadius"
                    :min="0"
                    :max="24"
                    class="flex-1"
                  />
                  <span
                    class="inline-block w-[44px] rounded-[6px] bg-zinc-50 py-1 text-center font-mono text-[13px] text-zinc-600"
                  >
                    {{ formState.globalRadius }}px
                  </span>
                </div>
              </FormItem>

              <!-- 支付方式卡片圆角 -->
              <FormItem
                :extra="$t('merchant.theme.extra.cardRadius')"
                :label="$t('merchant.theme.form.cardRadius')"
              >
                <div class="flex items-center gap-4">
                  <Slider
                    v-model:value="formState.cardRadius"
                    :min="0"
                    :max="24"
                    class="flex-1"
                  />
                  <span
                    class="inline-block w-[44px] rounded-[6px] bg-zinc-50 py-1 text-center font-mono text-[13px] text-zinc-600"
                  >
                    {{ formState.cardRadius }}px
                  </span>
                </div>
              </FormItem>

              <!-- 文本色 -->
              <FormItem
                :extra="$t('merchant.theme.extra.textColor')"
                :label="$t('merchant.theme.form.textColor')"
              >
                <Popover
                  trigger="click"
                  :get-popup-container="getPopupContainer"
                >
                  <template #content>
                    <ColorPicker
                      :is-widget="true"
                      disable-alpha
                      format="hex"
                      v-model:pure-color="formState.textColor"
                      disable-history
                    />
                  </template>
                  <div
                    class="group flex w-fit cursor-pointer items-center gap-3 rounded-[8px] border border-zinc-200 px-3 py-2 transition-all hover:border-zinc-300 hover:shadow-sm active:scale-[0.98]"
                  >
                    <div
                      class="h-[28px] w-[28px] rounded-[6px] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                      :style="{ background: formState.textColor }"
                    ></div>
                    <span class="font-mono text-[13px] text-zinc-600">
                      {{ formState.textColor }}
                    </span>
                  </div>
                </Popover>
              </FormItem>

              <!-- 页面背景色 -->
              <FormItem
                :extra="$t('merchant.theme.extra.pageBackground')"
                :label="$t('merchant.theme.form.pageBackground')"
              >
                <Popover
                  trigger="click"
                  :get-popup-container="getPopupContainer"
                >
                  <template #content>
                    <ColorPicker
                      :is-widget="true"
                      disable-alpha
                      format="hex"
                      v-model:pure-color="formState.pageBackground"
                      disable-history
                    />
                  </template>
                  <div
                    class="group flex w-fit cursor-pointer items-center gap-3 rounded-[8px] border border-zinc-200 px-3 py-2 transition-all hover:border-zinc-300 hover:shadow-sm active:scale-[0.98]"
                  >
                    <div
                      class="h-[28px] w-[28px] rounded-[6px] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                      :style="{ background: formState.pageBackground }"
                    ></div>
                    <span class="font-mono text-[13px] text-zinc-600">
                      {{ formState.pageBackground }}
                    </span>
                  </div>
                </Popover>
              </FormItem>

              <!-- 自定义按钮 -->
              <FormItem
                :extra="$t('merchant.theme.extra.useCustomButtonStyle')"
                :label="$t('merchant.theme.form.useCustomButtonStyle')"
              >
                <Switch v-model:checked="formState.useCustomButtonStyle" />
              </FormItem>

              <template v-if="formState.useCustomButtonStyle">
                <FormItem
                  :extra="$t('merchant.theme.extra.buttonBackground')"
                  :label="$t('merchant.theme.form.buttonBackground')"
                >
                  <Popover
                    trigger="click"
                    :get-popup-container="getPopupContainer"
                  >
                    <template #content>
                      <ColorPicker
                        :is-widget="true"
                        disable-alpha
                        format="hex"
                        v-model:pure-color="formState.buttonBackground"
                        disable-history
                      />
                    </template>
                    <div
                      class="group flex w-fit cursor-pointer items-center gap-3 rounded-[8px] border border-zinc-200 px-3 py-2 transition-all hover:border-zinc-300 hover:shadow-sm active:scale-[0.98]"
                    >
                      <div
                        class="h-[28px] w-[28px] rounded-[6px] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                        :style="{ background: formState.buttonBackground }"
                      ></div>
                      <span class="font-mono text-[13px] text-zinc-600">
                        {{ formState.buttonBackground }}
                      </span>
                    </div>
                  </Popover>
                </FormItem>

                <FormItem
                  :extra="$t('merchant.theme.extra.buttonTextColor')"
                  :label="$t('merchant.theme.form.buttonTextColor')"
                >
                  <Popover
                    trigger="click"
                    :get-popup-container="getPopupContainer"
                  >
                    <template #content>
                      <ColorPicker
                        :is-widget="true"
                        disable-alpha
                        format="hex"
                        v-model:pure-color="formState.buttonTextColor"
                        disable-history
                      />
                    </template>
                    <div
                      class="group flex w-fit cursor-pointer items-center gap-3 rounded-[8px] border border-zinc-200 px-3 py-2 transition-all hover:border-zinc-300 hover:shadow-sm active:scale-[0.98]"
                    >
                      <div
                        class="h-[28px] w-[28px] rounded-[6px] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                        :style="{ background: formState.buttonTextColor }"
                      ></div>
                      <span class="font-mono text-[13px] text-zinc-600">
                        {{ formState.buttonTextColor }}
                      </span>
                    </div>
                  </Popover>
                </FormItem>
              </template>
            </Form>
          </div>

          <!-- 底部操作 -->
          <div
            v-access:code="['portal:merchant:edit']"
            class="flex gap-3 border-t border-zinc-100 px-6 py-4"
          >
            <Button
              type="primary"
              class="flex-1"
              :loading="loading"
              @click="handleSave"
            >
              {{ $t('settings.merchant.setting.accountDetails.save') }}
            </Button>
            <Button
              class="flex-1"
              :disabled="isDefaultConfig"
              @click="handleReset"
            >
              {{ $t('merchant.theme.reset') }}
            </Button>
          </div>
        </template>
      </div>
    </div>

    <!-- 右侧预览 -->
    <div class="flex flex-1 flex-col">
      <div
        class="rounded-[12px] border border-zinc-200 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)]"
      >
        <!-- 头部提示 -->
        <div class="border-b border-zinc-100 px-6 py-3">
          <span class="text-[13px] text-zinc-400">
            {{ $t('merchant.theme.previewTip') }}
          </span>
        </div>

        <!-- 预览区域 -->
        <div class="p-4">
          <template v-if="!initialized">
            <Skeleton active :paragraph="{ rows: 12 }" />
          </template>
          <ThemePreview
            v-else
            :theme-color="formState.themeColor"
            :global-radius="formState.globalRadius"
            :card-radius="formState.cardRadius"
            :text-color="formState.textColor"
            :page-background="formState.pageBackground"
            :use-custom-button-style="formState.useCustomButtonStyle"
            :button-background="formState.buttonBackground"
            :button-text-color="formState.buttonTextColor"
          />
        </div>
      </div>
    </div>
  </div>
</template>
