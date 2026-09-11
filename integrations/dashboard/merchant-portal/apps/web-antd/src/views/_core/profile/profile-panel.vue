<script setup lang="ts">
import type { UserProfile } from '#/api/system/profile/model';

import { computed } from 'vue';

import { preferences } from '@vben/preferences';

import { Card, Tooltip } from 'ant-design-vue';

import { userUpdateAvatar } from '#/api/system/profile';
import { CropperAvatar } from '#/components/cropper';

import FieldDescription from './components/field-description.vue';

const props = defineProps<{ profile?: UserProfile }>();

defineEmits<{
  // 头像上传完毕
  uploadFinish: [];
}>();

const avatar = computed(
  () => props.profile?.user.avatar || preferences.app.defaultAvatar,
);
</script>

<template>
  <Card size="small" :bordered="false">
    <div
      class="flex w-full items-center justify-center gap-[44px] p-4"
      v-if="profile"
    >
      <div class="flex gap-[14px]">
        <Tooltip :title="$t('profile.clickToUploadAvatar')">
          <div class="relative">
            <CropperAvatar
              :show-btn="false"
              :upload-api="userUpdateAvatar"
              :value="avatar"
              width="60"
            />
            <div
              class="absolute bottom-[20px] right-0 flex size-[20px] items-center justify-center rounded-full border border-[##DEE2EB] bg-white"
            >
              <span class="icon-[ion--camera-outline] text-[10px]"></span>
            </div>
          </div>
        </Tooltip>
        <div class="flex flex-col justify-center">
          <span class="text-lg font-semibold text-[#30343D]">
            {{ profile.user.nickName }}
          </span>
          <span class="text-sm text-[#C2C7D4]">
            {{ profile.user.email }}
          </span>
        </div>
      </div>
      <div class="flex flex-1 flex-wrap items-center gap-[34px]">
        <FieldDescription
          class="flex-1"
          :top="{
            icon: 'icon-[mynaui--user]',
            title: $t('profile.userId'),
            value: String(profile.user.userId),
          }"
          :bottom="{
            icon: 'icon-[icon-park-outline--phone]',
            title: $t('profile.phoneNumber'),
            value: profile.user.phonenumber || '-',
          }"
        />
        <FieldDescription
          class="flex-1"
          :top="{
            icon: 'icon-[mdi--company]',
            title: $t('profile.company'),
            value: profile.user.tenantName,
          }"
        />
        <!-- <FieldDescription
        class="flex-1"
        :top="{
          icon: 'icon-[mdi--clock-outline]',
          title: $t('profile.lastLogin'),
          value: profile.user.loginDate || '-',
        }"
      /> -->
        <!-- :top="{
          icon: 'icon-[mdi--email-outline]',
          title: $t('profile.email'),
          value: profile.user.email,
        }" -->
      </div>
    </div>
  </Card>
</template>
