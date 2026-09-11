<script setup lang="ts">
import type { KybAccountType } from '#/api/portal/kyb/model';

import { computed, onMounted } from 'vue';

import { message } from 'ant-design-vue';

import { $t } from '#/locales';
import { useKybStore } from '#/store/kyb';
import { useOnboardingStore } from '#/store/onboarding';

const kyb = useKybStore();
const onboarding = useOnboardingStore();

const selected = computed(() => kyb.accountType);

/** 个人开户是否开放：以 /guide 的 individualKycEnabled 为准，false 时卡片置灰不可选 */
const individualEnabled = computed(() => onboarding.individualKycEnabled);

const cards = computed(() => [
  {
    type: 'company' as KybAccountType,
    title: $t('kyb.accountType.companyTitle'),
    desc: $t('kyb.accountType.companyDesc'),
    disabled: false,
    points: [
      $t('kyb.accountType.companyPoint1'),
      $t('kyb.accountType.companyPoint2'),
      $t('kyb.accountType.companyPoint3'),
    ],
  },
  {
    // 个人开户仅在后端开放（individualKycEnabled=true）时可选，否则置灰占位
    type: 'personal' as KybAccountType,
    title: $t('kyb.accountType.individualTitle'),
    desc: $t('kyb.accountType.individualDesc'),
    disabled: !individualEnabled.value,
    points: [
      $t('kyb.accountType.individualPoint1'),
      $t('kyb.accountType.individualPoint2'),
      $t('kyb.accountType.individualPoint3'),
    ],
  },
]);

function choose(type: KybAccountType, disabled: boolean) {
  if (disabled) {
    return;
  }
  kyb.setAccountType(type);
}

onMounted(() => {
  // individualKycEnabled 由宿主（kyb/index.vue）在渲染步骤前已 await refreshGuide 拉到，
  // 此处直接读 store 即可，无需再次 refreshGuide（避免重复 /guide 请求）。
  // 默认选中企业开户；个人开户只能在开放后由用户点击切换（choose 已拦截置灰卡片）
  if (!kyb.accountType) {
    kyb.setAccountType('company');
  }
});

// 暴露给容器的步骤契约
async function validate() {
  if (!kyb.accountType) {
    message.warning($t('kyb.accountType.required'));
    return false;
  }
  return true;
}
function collect() {
  // 开户类型在点击时已写入 store，无需额外收集
}
defineExpose({ collect, validate });
</script>

<template>
  <div>
    <h2 class="text-foreground mb-6 text-xl font-bold">
      {{ $t('kyb.accountType.title') }}
    </h2>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <button
        v-for="card in cards"
        :key="card.type"
        type="button"
        :disabled="card.disabled"
        class="relative rounded-xl border p-5 text-left transition-all"
        :class="
          card.disabled
            ? 'border-border cursor-not-allowed opacity-60'
            : selected === card.type
              ? 'border-primary bg-primary/5 ring-primary/20 ring-2'
              : 'border-border hover:border-primary/60'
        "
        @click="choose(card.type, card.disabled)"
      >
        <span
          v-if="card.disabled"
          class="bg-primary/10 text-primary absolute right-3 top-3 rounded-full px-2 py-0.5 text-[11px] font-semibold"
        >
          {{ $t('kyb.accountType.contactToEnable') }}
        </span>
        <div class="text-foreground mb-2 text-base font-bold">
          {{ card.title }}
        </div>
        <div class="text-muted-foreground mb-3 text-sm">{{ card.desc }}</div>
        <div class="flex flex-col gap-1.5">
          <span
            v-for="p in card.points"
            :key="p"
            class="text-muted-foreground flex items-center gap-2 text-xs"
          >
            <span class="text-green-600">✓</span>{{ p }}
          </span>
        </div>
      </button>
    </div>
  </div>
</template>
