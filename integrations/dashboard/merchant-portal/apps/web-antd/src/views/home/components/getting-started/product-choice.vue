<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Button, message } from 'ant-design-vue';

import {
  completeOnboardingProduct,
  saveTransactionMode,
} from '#/api/portal/kyb';
import { productAdd } from '#/api/product';
import { $t } from '#/locales';
import { useOnboardingStore } from '#/store/onboarding';

import SampleProductModal from './sample-product-modal.vue';

const props = defineProps<{ done: boolean }>();

const onboarding = useOnboardingStore();
const router = useRouter();

const submitting = ref(false);
const modalOpen = ref(false);

const mode = computed(() => onboarding.productPriceMode);
const needsMode = computed(() => onboarding.productNeedsMode);
const canSelect = computed(
  () => !submitting.value && (!props.done || needsMode.value),
);

// 完成态以后端 transactionMode（方向唯一真源）为准：FIXED_PRODUCT→固定商品、
// ONE_TIME→临时订单；未返回时不高亮。未完成态使用会话 mode 驱动选择和操作行文案。
const effectiveMode = computed<'priceDataList' | 'registered' | null>(() => {
  if (props.done && onboarding.productModeConfirmed) {
    switch (onboarding.transactionMode) {
      case 'FIXED_PRODUCT': {
        return 'registered';
      }
      case 'ONE_TIME': {
        return 'priceDataList';
      }
      default: {
        return null;
      }
    }
  }
  return mode.value;
});

const choices = [
  { value: 'priceDataList', key: 'choiceOnetime' },
  { value: 'registered', key: 'choiceRegistered' },
] as const;

// 操作行随所选方案切换：标题 / 提示 / 按钮文案
const selectedChoice = computed(
  () => choices.find((c) => c.value === mode.value) ?? choices[0],
);

function select(value: 'priceDataList' | 'registered') {
  // 完成后方案已锁定，不再允许切换
  if (!canSelect.value) {
    return;
  }
  onboarding.setProductPriceMode(value);
}

const SAMPLE = {
  name: 'Starter Plan',
  priceText: 'USD 10.00',
};

// 展开第三步 + force 刷新对齐后端 productStatus（第二步 DONE 后推进到测试支付步）
async function markProductDone() {
  onboarding.setGsExpanded('devsetup');
  await onboarding.refreshGuide({ force: true });
}

async function onSubmit() {
  if (submitting.value) {
    return;
  }
  const selectedMode = mode.value;
  if (props.done && needsMode.value) {
    submitting.value = true;
    try {
      await saveTransactionMode(
        selectedMode === 'registered' ? 'FIXED_PRODUCT' : 'ONE_TIME',
      );
      await onboarding.refreshGuide({ force: true });
    } catch (error) {
      console.error('上线指引：确认首笔商品信息方向失败', error);
      message.error($t('getting-started.tasks.product.modeConfirmFailed'));
    } finally {
      submitting.value = false;
    }
    return;
  }
  if (selectedMode === 'priceDataList') {
    // 临时一次性订单：先落库方向 ONE_TIME，再调 productComplete 把第二步 productStatus
    // 置 DONE（无真实产品），随后跳转第三步
    submitting.value = true;
    try {
      await saveTransactionMode('ONE_TIME');
      await completeOnboardingProduct();
      await markProductDone();
    } catch (error) {
      console.error('上线指引：标记产品完成（临时订单）失败', error);
      message.error($t('getting-started.tasks.product.createFailed'));
    } finally {
      submitting.value = false;
    }
    return;
  }
  // 固定商品：先落库方向 FIXED_PRODUCT，再真实创建示例产品，后端据此自动把第二步置 DONE
  submitting.value = true;
  try {
    await saveTransactionMode('FIXED_PRODUCT');
    await productAdd({
      name: SAMPLE.name,
      taxCategory: 'DigitalGoodsOrService',
      // 图片按需省略传递（上线指引示例产品不带图）
      priceBoList: [
        {
          currency: 'USD',
          unitAmount: 10,
          priceType: 'ONETIME',
          isDefaultPrice: true,
        },
      ],
    });
    modalOpen.value = true;
  } catch (error) {
    console.error('上线指引：创建示例产品失败', error);
    message.error($t('getting-started.tasks.product.createFailed'));
  } finally {
    submitting.value = false;
  }
}

async function onModalGo() {
  modalOpen.value = false;
  // 先等 markProductDone 的 refreshGuide 落定，再跳转；否则跳转后组件卸载，
  // 刷新落在已卸载上下文，返回 Home 时第二步 done 态可能短暂不一致
  await markProductDone();
  router.push('/products');
}

async function onModalClose() {
  modalOpen.value = false;
  await markProductDone();
}
</script>

<template>
  <div>
    <p class="text-muted-foreground mb-3 text-xs leading-relaxed">
      {{ $t('getting-started.tasks.product.lead') }}
    </p>

    <!-- 卡片使用 radio 语义支持选择；描述内嵌 RouterLink，不能改用 button -->
    <div class="grid gap-3 sm:grid-cols-2" role="radiogroup">
      <div
        v-for="c in choices"
        :key="c.value"
        role="radio"
        :tabindex="canSelect ? 0 : -1"
        :aria-checked="effectiveMode === c.value"
        :aria-disabled="!canSelect"
        class="rounded-lg border p-3 text-left transition-colors"
        :class="[
          effectiveMode === c.value
            ? 'border-primary bg-primary/5'
            : 'border-border',
          canSelect ? 'cursor-pointer' : 'cursor-default',
          done && !needsMode ? 'opacity-60' : '',
          canSelect && effectiveMode !== c.value
            ? 'hover:border-primary/40'
            : '',
        ]"
        @click="select(c.value)"
        @keydown.enter.prevent="select(c.value)"
        @keydown.space.prevent="select(c.value)"
      >
        <div
          class="text-foreground mb-1 flex items-center gap-2 text-sm font-semibold"
        >
          <span
            class="flex size-4 items-center justify-center rounded-full border-[1.5px]"
            :class="
              effectiveMode === c.value ? 'border-primary' : 'border-[#c5cdd9]'
            "
          >
            <span
              v-if="effectiveMode === c.value"
              class="bg-primary size-2 rounded-full"
            ></span>
          </span>
          {{ $t(`getting-started.tasks.product.${c.key}.title`) }}
        </div>
        <p class="text-muted-foreground pl-6 text-xs leading-relaxed">
          <!-- 固定商品卡：描述内嵌 Products 链接（跳转逻辑同第三步橙色内链） -->
          <i18n-t
            v-if="c.key === 'choiceRegistered'"
            :keypath="`getting-started.tasks.product.${c.key}.desc`"
            tag="span"
          >
            <template #link>
              <RouterLink
                to="/products"
                class="text-primary font-medium hover:underline"
                @click.stop
              >
                {{ $t(`getting-started.tasks.product.${c.key}.descLink`) }}
              </RouterLink>
            </template>
          </i18n-t>
          <template v-else>
            {{ $t(`getting-started.tasks.product.${c.key}.desc`) }}
          </template>
        </p>
      </div>
    </div>

    <!-- 操作行（对齐原型 .gs-product-action）：左侧所选方案标题 + 提示，右侧按钮 -->
    <div
      v-if="!done || needsMode"
      class="border-border bg-muted/30 mt-3 flex flex-col items-start gap-3 rounded-lg border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
    >
      <span class="text-muted-foreground text-xs leading-relaxed">
        <b class="text-foreground font-semibold">
          {{ $t(`getting-started.tasks.product.${selectedChoice.key}.title`) }}
        </b>
        <template v-if="!needsMode">
          {{ $t(`getting-started.tasks.product.${selectedChoice.key}.hint`) }}
        </template>
      </span>
      <Button
        type="primary"
        size="small"
        :loading="submitting"
        class="w-full shrink-0 sm:w-auto"
        @click="onSubmit"
      >
        <template v-if="submitting">
          {{
            $t(
              needsMode
                ? 'getting-started.tasks.product.modeConfirming'
                : 'getting-started.tasks.product.creating',
            )
          }}
        </template>
        <template v-else-if="needsMode && mode === 'registered'">
          {{ $t('getting-started.tasks.product.confirmRegistered') }}
        </template>
        <template v-else-if="needsMode">
          {{ $t('getting-started.tasks.product.confirmOnetime') }}
        </template>
        <template v-else-if="mode === 'registered'">
          {{ $t('getting-started.tasks.product.actionRegistered') }}
        </template>
        <template v-else>
          {{ $t('getting-started.tasks.product.actionOnetime') }}
        </template>
      </Button>
    </div>

    <!-- 完成结果绿框：按后端锁定的 transactionMode 区分文案，
         effectiveMode 未确定前不渲染，避免闪错。 -->
    <div
      v-if="done && onboarding.productModeConfirmed && effectiveMode"
      class="mt-3 flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-xs leading-relaxed"
    >
      <span class="font-semibold text-green-700">
        {{ $t('getting-started.successMarkerLabel') }}
      </span>
      <span class="text-green-800">
        <template v-if="effectiveMode === 'registered'">
          {{ $t('getting-started.tasks.product.successRegistered') }}
        </template>
        <template v-else>
          {{ $t('getting-started.tasks.product.successOnetime') }}
        </template>
      </span>
    </div>

    <SampleProductModal
      :open="modalOpen"
      :name="SAMPLE.name"
      :price="SAMPLE.priceText"
      @go="onModalGo"
      @close="onModalClose"
    />
  </div>
</template>
