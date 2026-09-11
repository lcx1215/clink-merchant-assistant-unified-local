<script setup lang="ts">
import { ref } from 'vue';

import { TabPane, Tabs } from 'ant-design-vue';

import UserOnlinePage from './user-online.vue';
import UserPage from './user.vue';

const activeTab = ref('user');
</script>

<template>
  <div class="container flex flex-col">
    <span class="mb-[8px] mt-[20px] text-[28px] font-bold">
      {{ $t('platform.user.title') }}
    </span>
    <div>
      <Tabs v-model:active-key="activeTab">
        <TabPane key="user" :tab="$t('settings.user.userManagement')">
          <UserPage class="!h-[calc(100vh-240px)]" :is-tenant-user="false" />
        </TabPane>
        <TabPane key="online" :tab="$t('settings.user.onlineUsers')">
          <UserOnlinePage class="!h-[calc(100vh-240px)]" />
        </TabPane>
      </Tabs>
    </div>
  </div>
</template>
