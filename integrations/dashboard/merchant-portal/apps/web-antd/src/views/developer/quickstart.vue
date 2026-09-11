<script setup lang="ts">
import { computed, ref } from 'vue';

import { message } from 'ant-design-vue';

import { $t } from '#/locales';

type Mode = 'custom' | 'prebuilt';

const mode = ref<Mode>('prebuilt');

/** 接口参考文档地址 */
const API_REF_URL = 'https://docs.clinkbill.com/api-reference/introduction';

/** 价格来源切换：名称 + 副提示（对齐原型双模式 tab） */
const modeTabs = computed(() => [
  {
    value: 'prebuilt' as Mode,
    name: $t('developer.quickstart.modePrebuilt'),
    hint: $t('developer.quickstart.modePrebuiltHint'),
  },
  {
    value: 'custom' as Mode,
    name: $t('developer.quickstart.modeCustom'),
    hint: $t('developer.quickstart.modeCustomHint'),
  },
]);

const CODE_PREBUILT = `import json, os, time, urllib.request

BASE_URL = "https://uat-api.clinkbill.com"
SK_KEY   = os.environ["CLINK_SK_KEY"]   # sk_uat_xxx, server-side only

payload = {
    "customerEmail":    "buyer@example.com",
    "originalAmount":   10,
    "originalCurrency": "USD",
    "uiMode":           "hostedPage",
    "successUrl":       "https://your-site.com/success",
    "cancelUrl":        "https://your-site.com/cancel",
    "productId":        "prd_xxx",
    "priceId":          "price_xxx",
}

req = urllib.request.Request(
    BASE_URL + "/api/checkout/session",
    data=json.dumps(payload).encode("utf-8"),
    headers={
        "X-Timestamp":  str(int(time.time() * 1000)),
        "X-API-Key":    SK_KEY,
        "Content-Type": "application/json",
    },
    method="POST",
)

with urllib.request.urlopen(req, timeout=15) as resp:
    body = json.loads(resp.read().decode("utf-8"))

print(body["data"]["checkoutUrl"])`;

const CODE_CUSTOM = `import json, os, time, urllib.request

BASE_URL = "https://uat-api.clinkbill.com"
SK_KEY   = os.environ["CLINK_SK_KEY"]   # sk_uat_xxx, server-side only

price_items = [{
    "name":       "A One-time purchase",
    "quantity":   1,
    "unitAmount": 10,
    "currency":   "USD",
}]
# originalAmount must equal sum(unitAmount * quantity)
original_amount = sum(p["unitAmount"] * p["quantity"] for p in price_items)

payload = {
    "customerEmail":    "buyer@example.com",
    "originalAmount":   original_amount,
    "originalCurrency": "USD",
    "uiMode":           "hostedPage",
    "successUrl":       "https://your-site.com/success",
    "cancelUrl":        "https://your-site.com/cancel",
    "priceDataList":    price_items,
}

req = urllib.request.Request(
    BASE_URL + "/api/checkout/session",
    data=json.dumps(payload).encode("utf-8"),
    headers={
        "X-Timestamp":  str(int(time.time() * 1000)),
        "X-API-Key":    SK_KEY,
        "Content-Type": "application/json",
    },
    method="POST",
)

with urllib.request.urlopen(req, timeout=15) as resp:
    body = json.loads(resp.read().decode("utf-8"))

print(body["data"]["checkoutUrl"])`;

const code = computed(() =>
  mode.value === 'custom' ? CODE_CUSTOM : CODE_PREBUILT,
);
// ③ 的标题（加粗变深，与所选模式名一致），其余正文与 ①② 同色
const noteModeTitle = computed(() =>
  mode.value === 'custom'
    ? $t('developer.quickstart.modeCustom')
    : $t('developer.quickstart.modePrebuilt'),
);
const noteMode = computed(() =>
  mode.value === 'custom'
    ? $t('developer.quickstart.noteCustom')
    : $t('developer.quickstart.notePrebuilt'),
);
// 代码块标题栏 label：文件名 · 当前模式 · 运行时，随模式联动（对齐原型）
const codeLabel = computed(
  () =>
    `clink_checkout.py · ${
      mode.value === 'custom'
        ? $t('developer.quickstart.modeCustom')
        : $t('developer.quickstart.modePrebuilt')
    } · ${$t('developer.quickstart.codeRuntime')}`,
);

async function copyCode() {
  try {
    await navigator.clipboard.writeText(code.value);
    message.success($t('developer.quickstart.copySuccess'));
  } catch {
    message.error($t('developer.quickstart.copyFailed'));
  }
}
</script>

<template>
  <div class="mt-6 flex flex-col gap-4">
    <!-- 支付场景说明：先判断商品怎么收费（仅业务场景，不影响下方代码） -->
    <div
      class="bg-card border-border grid grid-cols-1 gap-5 rounded-xl border p-4 md:grid-cols-[210px_1fr]"
    >
      <div>
        <h3 class="text-foreground text-sm font-bold">
          {{ $t('developer.quickstart.paymentContextTitle') }}
        </h3>
        <p class="text-muted-foreground mt-1 text-xs leading-relaxed">
          {{ $t('developer.quickstart.paymentContextSub') }}
        </p>
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="border-primary/60 border-l-2 pl-3">
          <b class="text-foreground mb-1 block text-[13px]">
            {{ $t('developer.quickstart.paymentOneTime') }}
          </b>
          <span class="text-muted-foreground text-xs leading-relaxed">
            {{ $t('developer.quickstart.paymentOneTimeDesc') }}
          </span>
        </div>
        <div class="border-primary/60 border-l-2 pl-3">
          <b class="text-foreground mb-1 block text-[13px]">
            {{ $t('developer.quickstart.paymentSubscription') }}
          </b>
          <span class="text-muted-foreground text-xs leading-relaxed">
            {{ $t('developer.quickstart.paymentSubscriptionDesc') }}
          </span>
        </div>
      </div>
    </div>

    <!-- Quickstart 接入示例 -->
    <div class="bg-muted/40 border-border rounded-xl border p-5">
      <div class="mb-3">
        <h3 class="text-foreground text-sm font-bold">
          {{ $t('developer.quickstart.title') }}
        </h3>
        <p class="text-muted-foreground mt-1 text-xs leading-relaxed">
          {{ $t('developer.quickstart.subtitle') }}
        </p>
        <!-- 接口参考 -->
        <div
          class="text-muted-foreground mt-2.5 flex flex-wrap items-center gap-2 text-xs"
        >
          <span>{{ $t('developer.quickstart.apiRef') }}</span>
          <span
            class="border-primary/30 bg-primary/10 text-primary inline-flex h-[22px] items-center rounded border px-1.5 text-[11px] font-extrabold"
          >
            POST
          </span>
          <code
            class="border-border bg-card text-foreground rounded border px-1.5 py-0.5 font-mono text-xs"
          >
            /api/checkout/session
          </code>
          <a
            :href="API_REF_URL"
            target="_blank"
            class="text-primary font-semibold"
          >
            {{ $t('developer.quickstart.viewParams') }}
          </a>
        </div>
      </div>

      <!-- 价格来源切换 -->
      <div class="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          v-for="opt in modeTabs"
          :key="opt.value"
          type="button"
          class="flex flex-col gap-0.5 rounded-lg border p-3 text-left transition-all"
          :class="
            mode === opt.value
              ? 'border-primary bg-primary/5'
              : 'border-border hover:border-primary/50'
          "
          @click="mode = opt.value"
        >
          <span
            class="text-[13px] font-bold"
            :class="mode === opt.value ? 'text-primary' : 'text-foreground'"
          >
            {{ opt.name }}
          </span>
          <span class="text-muted-foreground text-[11px] leading-snug">
            {{ opt.hint }}
          </span>
        </button>
      </div>

      <!-- 代码块 -->
      <div class="overflow-hidden rounded-lg bg-[#0d1117]">
        <div
          class="flex items-center gap-1.5 border-b border-white/10 px-3 py-1.5"
        >
          <span class="h-2 w-2 rounded-full" style="background: #ff5f57"></span>
          <span class="h-2 w-2 rounded-full" style="background: #febc2e"></span>
          <span class="h-2 w-2 rounded-full" style="background: #28c840"></span>
          <span
            class="ml-1 flex-1 truncate font-mono text-[10.5px] text-white/50"
          >
            {{ codeLabel }}
          </span>
          <button
            type="button"
            class="rounded bg-white/10 px-2 py-0.5 text-[11px] text-white/80 transition hover:bg-white/20"
            @click="copyCode"
          >
            {{ $t('developer.quickstart.copyCode') }}
          </button>
        </div>
        <pre
          class="max-h-[420px] overflow-auto px-4 py-3 text-[12px] leading-relaxed text-[#c9d1d9]"
        ><code>{{ code }}</code></pre>
      </div>

      <!-- 说明 -->
      <div
        class="bg-card border-border mt-3 rounded-lg border px-3.5 py-3 text-xs leading-relaxed"
      >
        <p class="text-muted-foreground">
          ① {{ $t('developer.quickstart.noteBaseUrl') }}
        </p>
        <p class="text-muted-foreground mt-1">
          ② {{ $t('developer.quickstart.noteAuth') }}
        </p>
        <p class="text-muted-foreground mt-1">
          <!-- eslint-disable-next-line vue/html-closing-bracket-newline -->
          ③ <b class="text-foreground font-semibold">{{ noteModeTitle }}</b
          >{{ noteMode }}
        </p>
      </div>
    </div>
  </div>
</template>
