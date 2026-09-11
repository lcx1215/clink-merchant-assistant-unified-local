<script setup lang="ts">
import { Page } from '@vben/common-ui';

import { tenantUserAdd, tenantUserList } from '#/api/user';
import UserPage from '#/views/system/user/user.vue';
</script>

<template>
  <Page :auto-content-height="true">
    <div class="container h-full">
      <UserPage
        :list-api="tenantUserList"
        :add-api="tenantUserAdd"
        :is-tenant-user="true"
      />
    </div>
  </Page>
</template>
