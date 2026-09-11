<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { cn } from '@vben/utils';

import { TabPane, Tabs } from 'ant-design-vue';

import { useOnboardingStore } from '#/store/onboarding';

import ApiKeys from './api-keys.vue';
import PolishSkill from './polish-skill/index.vue';
import Quickstart from './quickstart.vue';
import Webhooks from './webhooks.vue';

// 支持从路由 query 指定初始 tab（上线指引第三步跳转用），非法值回退 apiKeys
const route = useRoute();
const VALID_TABS = new Set(['apiKeys', 'polishSkill', 'webhooks']);
const initialTab =
  typeof route.query.tab === 'string' && VALID_TABS.has(route.query.tab)
    ? route.query.tab
    : 'apiKeys';
const activeKey = ref(initialTab);

// 已在本页时点内链（?tab=webhooks 等）只改 query 不重挂，需 watch 手动切 tab；非法值不动
watch(
  () => route.query.tab,
  (tab) => {
    if (typeof tab === 'string' && VALID_TABS.has(tab)) {
      activeKey.value = tab;
    }
  },
);

const onboarding = useOnboardingStore();
// 与 Home 上线指引面板完全同口径：panelVisible = showGuide && !guideCompleted
// （showGuide 已统一「邀请码用户 + 环境开放」）。用户在 Home 显式点击「完成」、写回后端
// guideCompleted=true 后，Quickstart 随面板一起隐藏。无需额外 loaded 守卫——/guide 未返回前
// showGuide 默认 false、panelVisible 即为 false，不会闪现。
const showQuickstart = computed(() => onboarding.panelVisible);

onMounted(() => {
  onboarding.refreshGuide();
});
</script>

<template>
  <div :class="cn('container my-6 flex flex-col', 'rounded-lg bg-white')">
    <Tabs class="my-4" v-model:active-key="activeKey">
      <TabPane key="apiKeys" :tab="$t('developer.apiKeys')">
        <ApiKeys />
        <Quickstart v-if="showQuickstart" />
      </TabPane>
      <TabPane key="webhooks" :tab="$t('developer.webhooks')">
        <Webhooks />
      </TabPane>
      <TabPane key="polishSkill" :tab="$t('developer.skillMarketplace')">
        <PolishSkill />
      </TabPane>
      <!-- 新增右侧跳转tag标签 -->
      <template #rightExtra>
        <div class="flex">
          <a
            href="https://github.com/clinkbillcom/clink-integ-skills"
            class="text-primary"
            target="_blank"
          >
            {{ $t('developer.integrationSkills') }}
          </a>
          <a
            href="https://docs.clinkbill.com/api-reference/introduction"
            class="text-primary ml-5"
            target="_blank"
          >
            {{ $t('developer.developerDocumentation') }}
          </a>
        </div>
      </template>
    </Tabs>
  </div>
</template>
