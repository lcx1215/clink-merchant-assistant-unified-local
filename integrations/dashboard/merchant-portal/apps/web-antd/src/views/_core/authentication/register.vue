<script lang="ts" setup>
import type { VbenFormSchema } from '@vben/common-ui';
import type { Recordable } from '@vben/types';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationRegister, z } from '@vben/common-ui';
import { DEFAULT_HOME_PATH, LOGIN_PATH } from '@vben/constants';
import { $t } from '@vben/locales';
import { usePreferences } from '@vben/preferences';

import FingerprintJS from '@fingerprintjs/fingerprintjs';
import { useQRCode } from '@vueuse/integrations/useQRCode';
import { message } from 'ant-design-vue';

import { selfMerchantRegisterApi } from '#/api';
import { useAuthStore } from '#/store';

import TermsConsent from './terms-consent.vue';

const router = useRouter();
const authStore = useAuthStore();
const loading = ref(false);
const { locale } = usePreferences();

const passwordRule =
  /^(?=.*[A-Za-z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?]).{12,16}$/;

// NEED_MFA 时切到内联 OTP 绑定：跳独立页会丢 password 无法二次提交，故必须内联在本页。
const otpInfo = ref({
  otpEnable: false,
  otpUrl: '',
  bind: false, // optSecretStatus===1 即已绑定过
});
// 账号密码供 OTP 二次提交复用（不进 URL、不落盘，仅内存）
const cachedCredentials = ref<{ email: string; password: string }>({
  email: '',
  password: '',
});

let qrcode = useQRCode('', {
  errorCorrectionLevel: 'H',
  margin: 2,
});

const otpTitle = computed(() =>
  otpInfo.value.bind
    ? $t('ui.captcha.otpTitle')
    : $t('ui.captcha.otpTitleForUnBind'),
);
const otpSubTitle = computed(() =>
  otpInfo.value.bind
    ? $t('ui.captcha.otpSubTitle')
    : $t('ui.captcha.otpTitleTipForUnBind'),
);

const formSchema = computed((): VbenFormSchema[] => {
  // OTP 绑定阶段：仅渲染 OTP 输入（含二维码），复用登录页同款 VbenInputOtp。
  if (otpInfo.value.otpEnable) {
    return [
      {
        component: 'VbenInputOtp',
        componentProps: {
          otp: otpInfo.value.otpUrl.length > 0 ? qrcode : null,
          username: cachedCredentials.value.email,
          class: 'focus:border-primary',
          placeholder: $t('authentication.codeTip', [6]),
          title: otpTitle,
          subTitle: otpSubTitle,
        },
        fieldName: 'otpCode',
        label: $t('authentication.otpCode'),
        rules: z.string().min(6, { message: $t('authentication.otpCodeTip') }),
      },
    ];
  }
  return [
    {
      component: 'VbenInput',
      componentProps: {
        placeholder: $t('authentication.email'),
      },
      fieldName: 'email',
      label: $t('authentication.email'),
      rules: z.string().email($t('authentication.emailValidErrorTip')),
    },
    {
      component: 'VbenInputPassword',
      componentProps: {
        placeholder: $t('authentication.password'),
      },
      fieldName: 'password',
      formItemClass: locale.value === 'zh-CN' ? 'pb-6' : 'pb-12',
      label: $t('authentication.password'),
      rules: z
        .string()
        .regex(passwordRule, $t('authentication.selfMerchantPasswordRule')),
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
            .string({
              required_error: $t('authentication.confirmPasswordRequired'),
            })
            .min(1, {
              message: $t('authentication.confirmPasswordRequired'),
            })
            .refine((value) => value === password, {
              message: $t('authentication.confirmPasswordTip'),
            });
        },
        triggerFields: ['password'],
      },
      fieldName: 'confirmPassword',
      label: $t('authentication.confirmPassword'),
    },
    {
      component: 'VbenInput',
      componentProps: {
        placeholder: $t('authentication.selfMerchantInviteCode'),
      },
      fieldName: 'inviteCode',
      label: $t('authentication.selfMerchantInviteCode'),
      rules: z.string().min(1, {
        message: $t('authentication.selfMerchantInviteCodeRequired'),
      }),
    },
  ];
});

async function handleSubmit(value: Recordable<any>) {
  // OTP 绑定阶段：复用 /auth/login 二次提交（注册接口不收 otpCode）。
  if (otpInfo.value.otpEnable) {
    await handleOtpSubmit(value.otpCode);
    return;
  }

  try {
    loading.value = true;
    const result = await selfMerchantRegisterApi({
      inviteCode: value.inviteCode,
      email: value.email,
      password: value.password,
    });
    message.success($t('authentication.selfMerchantRegisterSuccess'));

    // NEED_MFA：本页内联绑定 2FA，缓存账密供 OTP 二次提交
    if (result.onboardingStatus === 'NEED_MFA') {
      // otpUrl 缺失则生成不出绑定二维码、会卡死在空 OTP 页，兜底回登录页
      if (!result.otpUrl) {
        await router.push(LOGIN_PATH);
        return;
      }
      cachedCredentials.value = {
        email: value.email,
        password: value.password,
      };
      otpInfo.value = {
        otpEnable: true,
        otpUrl: result.otpUrl,
        bind: result.optSecretStatus === 1,
      };
      qrcode = useQRCode(otpInfo.value.otpUrl, {
        errorCorrectionLevel: 'H',
        margin: 2,
      });
      return;
    }

    // NEED_MERCHANT_NAME：要进完善资料流程，登录态三要素（token / 有效期 / 客户端ID）
    // 缺一即登录态不完整，兜底回登录页让用户正常登录
    if (
      result.onboardingStatus === 'NEED_MERCHANT_NAME' &&
      (!result.access_token || !result.expire_in || !result.client_id)
    ) {
      await router.push(LOGIN_PATH);
      return;
    }

    // 注册即登录：有 token 直接建登录态进完善资料流程，无 token 回退登录页
    const loggedIn = await authStore.afterSelfRegister(result);
    if (!loggedIn) {
      await router.push(LOGIN_PATH);
    }
  } finally {
    loading.value = false;
  }
}

/**
 * OTP 绑定阶段提交：复用 authStore.authLogin 走 /auth/login 二次提交，由其内部按
 * onboardingStatus 分流。注册路径不携带 altcha 为既定设计，无需补验证。
 */
async function handleOtpSubmit(otpCode: string) {
  try {
    loading.value = true;
    let deviceUid = '';
    try {
      const fingerPrint = await FingerprintJS.load();
      const deviceInfo = await fingerPrint.get();
      deviceUid = deviceInfo.visitorId;
    } catch (error) {
      // 设备指纹获取失败属前端异常，请求层不弹，单独提示后中止
      console.error('注册 OTP 绑定：获取设备指纹失败', error);
      message.error($t('ui.operationFailed'));
      return;
    }
    // 回调与登录页同口径：url 有值=中间态刷新二维码留页重试，url 空=登录成功跳首页。
    // 不传回调会让 authLogin 在「无 token 中间态」静默 no-op、用户卡死在 OTP 页。
    await authStore.authLogin(
      {
        emailAccount: cachedCredentials.value.email,
        password: cachedCredentials.value.password,
        otpCode,
        grantType: 'password',
        deviceUid,
      } as any,
      (url, bind) => {
        if (url) {
          otpInfo.value = {
            otpEnable: true,
            otpUrl: url === '1' ? '' : url,
            bind: bind ?? false,
          };
          qrcode = useQRCode(otpInfo.value.otpUrl, {
            errorCorrectionLevel: 'H',
            margin: 2,
          });
        } else {
          router.push(DEFAULT_HOME_PATH);
        }
      },
    );
  } catch (error) {
    // authLogin 的请求错误（如验证码错误）请求层已弹提示，此处仅兜底避免未捕获 promise 冒泡
    console.error('注册 OTP 绑定提交失败', error);
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <AuthenticationRegister
    :form-schema="formSchema"
    :loading="loading"
    :title="otpInfo.otpEnable ? otpTitle : undefined"
    :sub-title="otpInfo.otpEnable ? otpSubTitle : undefined"
    @submit="handleSubmit"
  >
    <!-- 邀请码提示与同意条款仅属于注册表单阶段，OTP 绑定阶段隐藏 -->
    <template v-if="!otpInfo.otpEnable" #afterForm>
      <div class="text-muted-foreground -mt-2 mb-2 text-[0.8rem]">
        {{ $t('authentication.selfMerchantInviteCodeHelpPrefix') }}
        <span class="text-primary">contact@clinkbill.com</span>
        {{ $t('authentication.selfMerchantInviteCodeHelpSuffix') }}
      </div>
    </template>

    <template v-if="!otpInfo.otpEnable" #below-action>
      <TermsConsent />
    </template>
  </AuthenticationRegister>
</template>
