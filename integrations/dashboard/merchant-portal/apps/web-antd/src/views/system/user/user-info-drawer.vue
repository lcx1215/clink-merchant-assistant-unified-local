<script setup lang="ts">
import type { User } from '#/api/system/user/model';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { dictDataInfo } from '#/api/system/dict/dict-data';
import { findUserInfo } from '#/api/system/user';
import { DescriptionItem } from '#/components/common';

const user = ref<User>();
const roles = ref<string | undefined>('');
const merchants = ref<string | undefined>('');

const [BasicDrawer, drawerApi] = useVbenDrawer({
  class: 'w-[600px]',
  title: $t('platform.user.details'),
  footer: false,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { userId } = drawerApi.getData() as {
      userId: string;
    };
    const { user: respUser, merchants: respMerchants } =
      await findUserInfo(userId);
    user.value = respUser;

    // 从字典取值 然后展示
    const roleOptions = await dictDataInfo(DictEnum.role_id);
    const roleNames = respUser?.roleIds
      .map((item) => {
        return (
          roleOptions.find((dict) => item === dict.dictValue)?.dictLabel ?? '-'
        );
      })
      .join(', ');

    const merchantNames = respUser?.merchantIds
      .map((item) => {
        return (
          respMerchants.find((m) => m.merchantId === item)?.merchantName ?? '-'
        );
      })
      .join(', ');

    roles.value = roleNames;
    merchants.value = merchantNames;

    drawerApi.drawerLoading(false);
  },
  onClosed() {
    user.value = undefined;
    roles.value = '';
    merchants.value = '';
  },
});
</script>

<template>
  <BasicDrawer>
    <div v-if="user" id="merchant-descriptions" class="flex flex-col">
      <DescriptionItem :label="$t('platform.user.email')" :value="user.email" />
      <DescriptionItem
        :label="$t('platform.user.phoneNumber')"
        :value="user.phonenumber"
      />
      <DescriptionItem
        :label="$t('platform.user.nickName')"
        :value="user.nickName"
      />
      <DescriptionItem :label="$t('platform.user.role')">
        <template #content> {{ roles }} </template>
      </DescriptionItem>
      <DescriptionItem :label="$t('platform.user.merchantAccess')">
        <template #content> {{ merchants }} </template>
      </DescriptionItem>
      <DescriptionItem
        :label="$t('settings.merchant.note')"
        :value="user.remark ?? '-'"
      />
    </div>
  </BasicDrawer>
</template>
