<script setup lang="ts">
import type { UserProfile } from '#/api/system/profile/model';

import { onMounted, onUnmounted, ref } from 'vue';

import { useUserStore } from '@vben/stores';

import { userProfile } from '#/api/system/profile';
import { useAuthStore } from '#/store';

import { emitter } from './mitt';
import ProfilePanel from './profile-panel.vue';
import ProfileSkeleton from './profile-skeleton.vue';
import SettingPanel from './setting-panel.vue';

const profile = ref<UserProfile>();
const loading = ref(true);
async function loadProfile() {
  if (!profile.value) {
    loading.value = true;
  }

  try {
    const resp = await userProfile();
    profile.value = resp;
  } finally {
    loading.value = false;
  }
}

onMounted(loadProfile);

const authStore = useAuthStore();
const userStore = useUserStore();
/**
 * ToDo 接口重复
 */
async function handleUploadFinish() {
  // 重新加载用户信息
  await loadProfile();
  // 更新store
  const userInfo = await authStore.fetchUserInfo();
  userStore.setUserInfo(userInfo);
}

onMounted(() => emitter.on('updateProfile', loadProfile));
onUnmounted(() => emitter.off('updateProfile'));
</script>

<template>
  <div class="container">
    <div class="mt-6 flex flex-col gap-4">
      <template v-if="loading && !profile">
        <ProfileSkeleton />
      </template>

      <template v-else>
        <!-- 左侧 -->
        <ProfilePanel :profile="profile" @upload-finish="handleUploadFinish" />
        <!-- 右侧 -->
        <SettingPanel
          v-if="profile"
          :profile="profile"
          class="flex-1 overflow-hidden"
        />
      </template>
    </div>
  </div>
</template>
