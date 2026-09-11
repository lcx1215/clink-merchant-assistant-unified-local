<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { useUserStore } from '@vben/stores';

import { Button, message } from 'ant-design-vue';
import dayjs from 'dayjs';
import dayjsUTCPlugin from 'dayjs/plugin/utc';

import { standardApikeyList } from '#/api/portal/apikey';
import { createCheckoutSession } from '#/api/portal/checkout';
import { merchantInfo } from '#/api/portal/merchant';
import { $t } from '#/locales';
import { useMerchantStore } from '#/store/merchant';
import { useOnboardingStore } from '#/store/onboarding';

import { resolveTestProduct } from './use-test-product';

const emit = defineEmits<{ goProduct: [] }>();

// expiryTime 无时区标记，须按 UTC 解析（new Date 直解在 Safari 得 Invalid Date、Chrome 当本地时区偏移）
dayjs.extend(dayjsUTCPlugin);

const onboarding = useOnboardingStore();
const userStore = useUserStore();
const merchantStore = useMerchantStore();
const router = useRouter();

// 允许生成的商户状态：0 正常 / 4 仅收款 / 5 收款审核拒绝；其余（禁用/审核中/拒绝/开户未过）拦截
const MERCHANT_STATUS_ALLOWED = new Set(['0', '4', '5']);

const generated = computed(() => onboarding.checkoutUrlGenerated);
const generating = ref(false);

// 按第二步 transactionMode 分流组装 checkout 请求体
async function buildPayload(): Promise<null | Record<string, any>> {
  const base: Record<string, any> = {
    // 网关要求 customerEmail 必填且空串也拒，用户邮箱可能为空，故用测试邮箱兜底
    customerEmail: userStore.userInfo?.email || 'test@clinkbill.com',
    uiMode: 'hostedPage',
  };

  const onetime = () => ({
    ...base,
    originalAmount: 10,
    originalCurrency: 'USD',
    priceDataList: [
      {
        name: 'Clink Test Order',
        quantity: 1,
        unitAmount: 10,
        currency: 'USD',
      },
    ],
  });

  if (onboarding.transactionMode === 'FIXED_PRODUCT') {
    const test = await resolveTestProduct();
    // 金额/币种跟随产品真实价格，避免写死 10 USD 与其价冲突。须同时具备 priceId + 金额 + 币种
    // 才走固定商品分支——缺任一（无可用一次性价/归档/仅订阅）都兜底临时单，避免发出缺金额的畸形请求
    if (
      test.hasProduct &&
      test.priceId &&
      typeof test.unitAmount === 'number' &&
      test.currency
    ) {
      return {
        ...base,
        originalAmount: test.unitAmount,
        originalCurrency: test.currency,
        productId: test.productId,
        priceId: test.priceId,
      };
    }
    return onetime();
  }

  return onetime();
}

async function generate() {
  // 产品未完成或首笔商品信息方向尚未落库时，都不能默认生成临时订单 Checkout。
  if (!onboarding.productDone || !onboarding.transactionMode) {
    message.warning($t('getting-started.tasks.devsetup.checkout.needProduct'));
    emit('goProduct');
    return;
  }
  generating.value = true;
  try {
    // 状态门禁：实时拉 merchantInfo 取最新 status（后台随时可改，缓存会失真），拉取失败按不放行
    const id = merchantStore.currentMechantId;
    const merchant = id ? await merchantInfo(id) : null;
    if (!merchant || !MERCHANT_STATUS_ALLOWED.has(merchant.status ?? '')) {
      message.warning(
        $t('getting-started.tasks.devsetup.checkout.merchantBlocked'),
      );
      return;
    }
    // 拉全量避免 roll 后多条 SK 漏判「无 SK」
    const { rows } = await standardApikeyList({ pageNum: 1, pageSize: 100 });
    // 只挑未过期 SK（expiryTime 空视为长期有效），避免选到 roll 后的失效条致鉴权失败。
    // 解析不出时间戳（NaN，格式与假定的 YYYY-MM-DD HH:mm:ss 不符）时保守放行：
    // 宁可让网关最终鉴权把关，也不因格式判断把有效 SK 误当过期而推用户去重建 key。
    const now = Date.now();
    const isUsableSk = (k: (typeof rows)[number]) => {
      if (k.keyType !== 'SK' || !k.keyValue) {
        return false;
      }
      if (!k.expiryTime) {
        return true;
      }
      const expiry = dayjs.utc(k.expiryTime).valueOf();
      return Number.isNaN(expiry) || expiry > now;
    };
    const sk = rows?.find((k) => isUsableSk(k));
    if (!sk?.keyValue) {
      message.warning($t('getting-started.tasks.devsetup.checkout.noApiKey'));
      router.push('/developers?tab=apiKeys');
      return;
    }
    const payload = await buildPayload();
    if (!payload) {
      return;
    }
    const res = await createCheckoutSession(sk.keyValue, payload);
    if (!res?.url) {
      message.error(
        $t('getting-started.tasks.devsetup.checkout.generateFailed'),
      );
      return;
    }
    onboarding.setCheckoutUrl(res.url);
    // 生成即完成第三步，刷新指引对齐后端 devSetupStatus
    await onboarding.refreshGuide({ force: true });
  } catch (error) {
    console.error('上线指引：生成测试 checkoutUrl 失败', error);
    message.error($t('getting-started.tasks.devsetup.checkout.generateFailed'));
  } finally {
    generating.value = false;
  }
}

/** 新标签打开托管收银台体验客户付款入口 */
function open() {
  if (onboarding.checkoutUrl) {
    window.open(onboarding.checkoutUrl, '_blank', 'noopener,noreferrer');
  }
}
</script>

<template>
  <div>
    <div
      v-if="generated"
      class="flex flex-wrap items-center gap-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5"
    >
      <span class="flex-1 text-xs leading-relaxed text-green-800">
        {{ $t('getting-started.tasks.devsetup.checkout.generatedTip') }}
      </span>
      <Button size="small" type="primary" @click="open">
        {{ $t('getting-started.tasks.devsetup.checkout.open') }}
      </Button>
    </div>
    <div
      v-else
      class="border-border flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2.5"
    >
      <span class="text-muted-foreground flex-1 text-xs leading-relaxed">
        {{ $t('getting-started.tasks.devsetup.checkout.generateTip') }}
      </span>
      <Button
        size="small"
        type="primary"
        ghost
        :loading="generating"
        @click="generate"
      >
        {{ $t('getting-started.tasks.devsetup.checkout.generate') }}
      </Button>
    </div>
  </div>
</template>
