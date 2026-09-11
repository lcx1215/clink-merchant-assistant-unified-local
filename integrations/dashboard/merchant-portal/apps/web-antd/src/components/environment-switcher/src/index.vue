<script setup lang="ts">
import { computed, ref } from 'vue';

import { SwapOutlined } from '@ant-design/icons-vue';
import { Button } from 'ant-design-vue';

import { switchToProduction } from '#/api/portal/kyb';
import { $t } from '#/locales';
import { useAuthStore } from '#/store';

const authStore = useAuthStore();

// 是否展示/目标地址/是否已同步由后端 getInfo 的 envSwitch 下发；文案前端本地 i18n。
const envSwitch = computed(() => authStore.envSwitch);
// 仅看 show 判定；老版本/异常未下发该字段时按「无则不展示」兜底。
const visible = computed(() => envSwitch.value?.show === true);
// 方向由 synced 判定：生产→沙盒方向 synced 恒为 null，UAT→生产方向为 true/false。
const label = computed(() =>
  envSwitch.value?.synced === null
    ? $t('component.envSwitch.toSandbox')
    : $t('component.envSwitch.toProd'),
);

const loading = ref(false);

// 新标签页打开目标环境；被浏览器拦截(返回 null)时降级为当前页跳转。
// 注意：不能传 noopener/noreferrer——带上后即便打开成功 window.open 也固定返回 null，
// 会被误判为拦截而把当前标签页一并跳走。改为手动断开 opener 保留同等安全收益。
function openTarget(url: string) {
  const win = window.open(url, '_blank');
  if (win) {
    win.opener = null;
  } else {
    window.location.href = url;
  }
}

async function handleJump() {
  const data = envSwitch.value;
  if (!data?.show || !data.targetUrl || loading.value) {
    return;
  }
  // synced 仅 UAT→生产方向有意义：false 时首次跳转需先触发跨账号同步。
  // null(生产→沙盒) / true(已同步) 直接跳转。
  if (data.synced === false) {
    try {
      loading.value = true;
      // 触发同步：返回 true/false 都视为成功(后端幂等)；
      // 失败(code!=200)已由 requestClient 统一提示并抛错，此处仅拦截不跳转。
      await switchToProduction();
    } catch {
      return;
    } finally {
      loading.value = false;
    }
  }
  openTarget(data.targetUrl);
}
</script>

<template>
  <div v-if="visible" class="mr-[16px] flex items-center">
    <Button shape="round" :loading="loading" @click="handleJump">
      <template #icon>
        <SwapOutlined />
      </template>
      {{ label }}
    </Button>
  </div>
</template>
