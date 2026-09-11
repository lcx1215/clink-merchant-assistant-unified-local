<script lang="ts" setup>
import type { LoginAndRegisterParams, VbenFormSchema } from '@vben/common-ui';

import type { CaptchaResponse } from '#/api/core/captcha';

import { computed, markRaw, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationLogin, z } from '@vben/common-ui';
import { DEFAULT_HOME_PATH } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import FingerprintJS from '@fingerprintjs/fingerprintjs';
import { useQRCode } from '@vueuse/integrations/useQRCode';
import { Button, Checkbox, Input } from 'ant-design-vue';
import { omit } from 'lodash-es';

import { altchaClick, altchaEnable } from '#/api/core/captcha';
// import { tenantList, type TenantResp } from '#/api';
import { useAuthStore } from '#/store';

import AltchaWidgetComponent from './altcha-widget-comp.vue';
import OAuthLogin from './oauth-login.vue';
import TermsConsent from './terms-consent.vue';

defineOptions({ name: 'Login' });

const authStore = useAuthStore();

const router = useRouter();

// const loginFormRef = useTemplateRef('loginFormRef');

const captchaInfo = ref<CaptchaResponse>({
  captchaEnabled: false,
  img: '',
  uuid: '',
});

const otpInfo = ref({
  otpEnable: false,
  otpUrl: '',
  username: '',
  // 是否已经扫码绑定过
  bind: false as boolean | undefined,
});

let qrcode = useQRCode('', {
  errorCorrectionLevel: 'H',
  margin: 2,
});

// async function loadCaptcha() {
//   try {
//     captchaLoading.value = true;

//     const resp = await captchaImage();
//     if (resp.captchaEnabled) {
//       resp.img = `data:image/png;base64,${resp.img}`;
//     }
//     captchaInfo.value = resp;
//   } catch (error) {
//     console.error(error);
//   } finally {
//     captchaLoading.value = false;
//   }
// }

onMounted(async () => {
  const resp = await altchaEnable();
  captchaInfo.value.captchaEnabled = resp.altchaEnabled;
});

const otpTitle = computed(() => {
  return otpInfo.value.bind
    ? $t('ui.captcha.otpTitle')
    : $t('ui.captcha.otpTitleForUnBind');
});

const otpSubTitle = computed(() => {
  return otpInfo.value.bind
    ? $t('ui.captcha.otpSubTitle')
    : $t('ui.captcha.otpTitleTipForUnBind');
});

const formSchema = computed((): VbenFormSchema[] => {
  return [
    {
      component: markRaw(Input),
      modelPropName: 'value',
      componentProps: {
        placeholder: $t('authentication.email'),
        size: 'large',
      },
      dependencies: {
        if: () => otpInfo.value.otpEnable === false,
        triggerFields: [''],
      },
      // defaultValue: 'clinkpay',
      fieldName: 'emailAccount',
      label: $t('authentication.email'),
      rules: z.string().email($t('authentication.emailValidErrorTip')),
    },
    {
      component: markRaw(Input.Password),
      modelPropName: 'value',
      componentProps: {
        size: 'large',
        placeholder: $t('authentication.password'),
      },
      dependencies: {
        if: () => otpInfo.value.otpEnable === false,
        triggerFields: [''],
      },
      // defaultValue: 'clinkpay',
      fieldName: 'password',
      label: $t('authentication.password'),
      rules: z.string().min(5, { message: $t('authentication.passwordTip') }),
    },
    {
      component: 'VbenInputOtp',
      componentProps: {
        otp:
          otpInfo.value.otpEnable && otpInfo.value.otpUrl.length > 0
            ? qrcode
            : null,
        username: otpInfo.value.username,
        class: 'focus:border-primary',
        placeholder: $t('authentication.codeTip', [6]),
        title: otpTitle,
        subTitle: otpSubTitle,
      },
      dependencies: {
        if: () => otpInfo.value.otpEnable,
        triggerFields: [''],
      },
      fieldName: 'otpCode',
      label: $t('authentication.otpCode'),
      rules: z.string().min(6, { message: $t('authentication.otpCodeTip') }),
    },
    {
      component: markRaw(Checkbox),
      modelPropName: 'checked',
      fieldName: 'rememberMfaDevice',
      label: '记住设备',
      defaultValue: false,
      dependencies: {
        if: () => otpInfo.value.otpEnable && !otpInfo.value.otpUrl,
        triggerFields: [''],
      },
      renderComponentContent() {
        return {
          default: () => $t('authentication.rememberDevice'),
        };
      },
    },
  ];
});

const altchaWidgetRef = ref<AltchaWidgetMethods | null>(null);
const currentCaptchaPayload = ref<string | undefined>('');
/**
 * init 初始化状态 即第一次进入
 * 和unverified的区别为不显示未校验的信息
 */
const currentCaptchaState = ref<'init' | AltchaState>('init');
// 未验证状态 显示错误信息
const notValid = computed(() => {
  return ['error', 'expired', 'unverified'].includes(currentCaptchaState.value);
});

const loginBtnDisabled = ref(false);
// 注册入口对所有环境开放（不再按生产环境隐藏）；仍在开启 OTP 登录时隐藏
const showSelfRegister = true;

async function handleAltchaStateChange(e: AltchaStateChangeEvent) {
  console.log(e);

  const { detail } = e;
  const { state, payload } = detail;

  // 设置为当前状态
  if (state) {
    currentCaptchaState.value = state;
  }

  switch (state) {
    case 'error':
    case 'expired': {
      currentCaptchaPayload.value = undefined;
      loginBtnDisabled.value = false;
      break;
    }

    case 'verified': {
      console.log(`完成验证 payload: ${payload}`);
      currentCaptchaPayload.value = payload;
      loginBtnDisabled.value = false;
      break;
    }

    // 校验中 loading
    case 'verifying': {
      currentCaptchaPayload.value = undefined;
      loginBtnDisabled.value = true;
      break;
    }

    default: {
      console.log(`状态改变 payload: ${payload}`);
      currentCaptchaPayload.value = undefined;
      loginBtnDisabled.value = false;
    }
  }
}

async function handleAccountLogin(values: LoginAndRegisterParams) {
  // 开启验证码 && instance
  // 校验验证码状态  只有verified才能通过
  if (captchaInfo.value.captchaEnabled && altchaWidgetRef.value) {
    // 获取当前状态
    const state = altchaWidgetRef.value.getState();
    // 设置
    altchaWidgetRef.value.setState(state);
    if (state !== 'verified') {
      // 已经在界面显示信息 不需要弹出提示
      // message.warning('请先完成验证');
      return;
    }
  }

  try {
    const requestParam: any = omit(values, ['code']);
    // 验证码
    if (captchaInfo.value.captchaEnabled) {
      // 图形验证码使用 过时
      // requestParam.code = values.code;
      requestParam.uuid = captchaInfo.value.uuid;

      // 添加payload
      requestParam.payload = currentCaptchaPayload.value;
    }
    // 添加deviceUid即浏览器指纹
    const fingerPrint = await FingerprintJS.load();
    const deviceInfo = await fingerPrint.get();
    const deviceId = deviceInfo.visitorId;
    // 添加请求参数
    requestParam.deviceUid = deviceId;
    console.log('requestParam', requestParam);
    // 登录
    await authStore.authLogin(requestParam, async (url, bind) => {
      if (url) {
        console.log('otpUrl', url);
        console.log('bind', bind);
        otpInfo.value = {
          otpEnable: true,
          otpUrl: url === '1' ? '' : url,
          username: requestParam.emailAccount,
          bind,
        };
        qrcode = useQRCode(otpInfo.value.otpUrl, {
          errorCorrectionLevel: 'H',
          margin: 2,
        });
        captchaInfo.value = {
          captchaEnabled: captchaInfo.value.captchaEnabled,
          img: captchaInfo.value.img,
          uuid: captchaInfo.value.uuid,
        };
      } else {
        // otpInfo.value.otpEnable = false;
        router.push(DEFAULT_HOME_PATH);
      }
    });
  } catch (error) {
    console.error(error);
    // 处理验证码错误
    if (error instanceof Error && captchaInfo.value.captchaEnabled) {
      // 刷新 (清空) 验证码
      /**
       * 后端存的有uuid 账号密码失败 uuid会失效  但是验证码本身是有效的
       * 失败后在这里重置状态 需要重新勾选
       */
      altchaWidgetRef.value?.clarify();
    }
  }
}

/**
 * 只能在https环境使用(除了localhost)
 */
async function customFetch() {
  const resp = await altchaClick();
  const { challenge, uuid } = resp;
  // set
  captchaInfo.value.uuid = uuid;
  // 必须返回json字符串
  return new Response(JSON.stringify(challenge));
}
</script>

<template>
  <AuthenticationLogin
    :form-schema="formSchema"
    :loading="authStore.loginLoading"
    :login-btn-disabled="loginBtnDisabled"
    :show-forget-password="otpInfo.otpEnable ? false : true"
    :show-register="showSelfRegister && !otpInfo.otpEnable"
    :show-remember-me="otpInfo.otpEnable ? false : true"
    :show-third-party-login="false"
    :show-code-login="false"
    :show-qrcode-login="false"
    :button-component="Button"
    :checkbox-component="Checkbox"
    :submit-btn-extra-props="{ size: 'large', type: 'primary' }"
    @submit="handleAccountLogin"
  >
    <!-- 可通过show-third-party-login控制是否显示第三方登录 -->
    <template #third-party-login>
      <OAuthLogin />
    </template>

    <template #below-action>
      <TermsConsent />
    </template>

    <template #form-footer>
      <div
        v-if="captchaInfo.captchaEnabled && otpInfo.otpEnable === false"
        :class="cn('relative pb-6')"
      >
        <!-- auto会在验证码过期后自动验证 -->
        <AltchaWidgetComponent
          ref="altchaWidgetRef"
          :style="{
            '--altcha-max-width': '100%',
            '--altcha-border-radius': '6px',
            '--altcha-color-border': notValid
              ? 'hsl(var(--destructive))'
              : 'hsl(var(--input))',
            '--altcha-color-border-focus': 'hsl(var(--primary-300))',
          }"
          :customfetch="customFetch"
          challengeurl="required"
          hidefooter
          @statechange="handleAltchaStateChange"
        />
        <div
          v-if="notValid"
          class="text-destructive absolute mt-1 text-[0.8rem]"
        >
          {{ $t('authentication.verifyRequiredTip') }}
        </div>
      </div>
    </template>
  </AuthenticationLogin>
</template>

<style lang="scss">
// login-background的兄弟元素
div.login-background + div {
  input:focus-visible {
    // 取消active的黑色边框
    --tw-ring-color: transparent !important;
  }
}

// 不响应右侧Logo的点击事件
a.altcha-logo {
  pointer-events: none;
  cursor: auto;
}
</style>
