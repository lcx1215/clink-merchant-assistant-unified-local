<script lang="ts" setup>
import type {
  ResetPasswordByEmailParams,
  VbenFormSchema,
} from '@vben/common-ui';

import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { AuthenticationResetPassword, z } from '@vben/common-ui';
import { LOGIN_PATH, PASSWORD_VALIDATE_REG } from '@vben/constants';
import { $t } from '@vben/locales';

import { Result, Skeleton, Spin } from 'ant-design-vue';

import { checkResetEmailToken } from '#/api';
import { useAuthStore } from '#/store';

defineOptions({ name: 'ResetPassword' });

const route = useRoute();

const token = route.query.token as string;

// 判断email和token是否存在
const router = useRouter();
if (!token) {
  router.replace(LOGIN_PATH);
}

const info = reactive({
  invalid: false,
  message: '',
});
const showSkeleton = ref(false);
onMounted(async () => {
  // 检测重置邮件的token是否有效  无效跳转到登录页
  try {
    showSkeleton.value = true;
    await checkResetEmailToken(token);
  } catch (error) {
    console.error(error);
    info.invalid = true;
    info.message = (error as Error).message;
  } finally {
    showSkeleton.value = false;
  }
});

const authStore = useAuthStore();

const loading = ref(false);

const minLength = 12;
const maxLength = 16;

const formSchema = computed((): VbenFormSchema[] => {
  return [
    {
      component: 'VbenInputPassword',
      componentProps: {
        class: 'focus:border-primary',
        placeholder: $t('authentication.password'),
      },
      fieldName: 'password',
      label: $t('authentication.password'),
      rules: z
        .string()
        .min(minLength, { message: $t('profile.minLength', [minLength]) })
        .max(maxLength, $t('profile.maxLength', [maxLength]))
        .regex(PASSWORD_VALIDATE_REG, $t('profile.passwordValidate')),
    },
    {
      component: 'VbenInputPassword',
      componentProps: {
        placeholder: $t('authentication.confirmPassword'),
      },
      dependencies: {
        rules(values) {
          const { password } = values;
          return z
            .string({ required_error: $t('authentication.passwordTip') })
            .min(minLength, {
              message: $t('authentication.passwordTip', [minLength]),
            })
            .max(maxLength, $t('profile.maxLength', [maxLength]))
            .regex(PASSWORD_VALIDATE_REG, $t('profile.passwordValidate'))
            .refine((value) => value === password, {
              message: $t('authentication.confirmPasswordTip'),
            });
        },
        triggerFields: ['password'],
      },
      fieldName: 'confirmPassword',
      label: $t('authentication.confirmPassword'),
    },
  ];
});

async function handleSubmit(values: Record<string, any>) {
  loading.value = true;
  console.log('reset password:', values);
  const requestParams: ResetPasswordByEmailParams = {
    password: values.password,
    resetToken: token,
  };
  console.log('reset password2:', requestParams);
  try {
    // 重置密码
    await authStore.resetPwdByEmail(requestParams);
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div>
    <Skeleton :loading="showSkeleton">
      <Spin :spinning="loading">
        <Result
          class="animation-fade-in"
          v-if="info.invalid"
          status="warning"
          :title="info.message"
        />
        <AuthenticationResetPassword
          class="animation-fade-in"
          v-show="!info.invalid"
          :form-schema="formSchema"
          :loading="loading"
          @submit="handleSubmit"
        />
      </Spin>
    </Skeleton>
  </div>
</template>

<style lang="scss" scoped>
@keyframes fade-in {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

.animation-fade-in {
  animation: fade-in 0.5s;
}
</style>
