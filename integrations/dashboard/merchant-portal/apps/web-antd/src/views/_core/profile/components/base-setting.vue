<script setup lang="ts">
import type { Recordable } from '@vben/types';

import type { UserProfile } from '#/api/system/profile/model';

import { onMounted } from 'vue';

import { $t } from '@vben/locales';
import { useUserStore } from '@vben/stores';

import { omit, pick } from 'lodash-es';

import { useVbenForm, z } from '#/adapter/form';
import { userProfileUpdate } from '#/api/system/profile';
import { useAuthStore } from '#/store';

import { emitter } from '../mitt';

const props = defineProps<{ profile: UserProfile }>();

const userStore = useUserStore();
const authStore = useAuthStore();

const [BasicForm, formApi] = useVbenForm({
  actionWrapperClass: 'text-right',
  wrapperClass:
    'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4',
  commonConfig: {
    labelWidth: 100,
  },
  layout: 'vertical',
  handleSubmit,
  resetButtonOptions: {
    show: false,
  },
  schema: [
    {
      component: 'Input',
      fieldName: 'userId',
      label: $t('profile.userId'),
      rules: 'required',
      componentProps: {
        disabled: true,
      },
    },
    {
      component: 'Input',
      fieldName: 'email',
      componentProps: {
        disabled: true,
      },
      label: $t('profile.email'),
      rules: z.string().email($t('profile.emailRequired')),
    },
    {
      component: 'Input',
      fieldName: 'nickName',
      label: $t('profile.nickname'),
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'phonenumber',
      label: $t('profile.phoneNumber'),
      rules: 'required',
    },
  ],
  submitButtonOptions: {
    content: $t('profile.update'),
  },
});

function buttonLoading(loading: boolean) {
  formApi.setState((prev) => ({
    ...prev,
    submitButtonOptions: { ...prev.submitButtonOptions, loading },
  }));
}

async function handleSubmit(values: Recordable<any>) {
  try {
    buttonLoading(true);
    const data = omit(values, ['email', 'userId']);
    await userProfileUpdate(data);
    // 更新store
    const userInfo = await authStore.fetchUserInfo();
    userStore.setUserInfo(userInfo);
    // 左边reload
    emitter.emit('updateProfile');
  } catch (error) {
    console.error(error);
  } finally {
    buttonLoading(false);
  }
}

onMounted(() => {
  const data = pick(props.profile.user, [
    'userId',
    'nickName',
    'email',
    'phonenumber',
  ]);
  formApi.setValues(data);
});
</script>

<template>
  <div class="mt-[16px] w-full">
    <BasicForm />
  </div>
</template>
