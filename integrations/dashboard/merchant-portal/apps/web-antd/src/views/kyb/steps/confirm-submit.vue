<script setup lang="ts">
import { computed } from 'vue';

import { DictEnum } from '@vben/constants';

import { kycStatusToSumsub } from '#/api/portal/kyb';
import { $t } from '#/locales';
import { useKybStore } from '#/store/kyb';
import { useOnboardingStore } from '#/store/onboarding';
import { getCountry } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';

import { sumsubIdDocTypeLabel } from '../options';

const kyb = useKybStore();
const onboarding = useOnboardingStore();

/**
 * 身份验证状态以 /guide 的 sumsubStatus（服务端权威）为准：验证步（sumsub-verify）的徽标态是
 * 组件本地的，已提交直达只读确认页时该步从未挂载、取不到；直接读 guide 才能正确显示已通过 /
 * 审核中，而非错显「未开始」。
 */
const verifyStatusLabel = computed(
  () =>
    `Sumsub ${$t(`kyb.verify.status.${kycStatusToSumsub(onboarding.guide.sumsubStatus)}`)}`,
);

const dash = '—';

/**
 * Sumsub 回传身份信息（姓名 / 证件类型 / 证件号，证件号明文不脱敏），与第 4 步口径一致：
 * 数据驱动——**只要 /guide 的 kycApplication 回传了三项中任一**就展示，不要求 sumsubStatus=VERIFIED；
 * 三项皆空则返回空数组、不展示这些行。数据来自 /guide，不另发请求。
 */
const verifyIdentityRows = computed<[string, string][]>(() => {
  const app = onboarding.guide.kycApplication;
  const name = app?.sumsubApplicantName ?? '';
  const docType = app?.sumsubIdDocType ?? '';
  const docNumber = app?.sumsubIdDocNumber ?? '';
  if (!name && !docType && !docNumber) {
    return [];
  }
  return [
    [$t('kyb.verify.identity.name'), name || dash],
    [$t('kyb.verify.identity.idType'), sumsubIdDocTypeLabel(docType) || dash],
    [$t('kyb.verify.identity.idNumber'), docNumber || dash],
  ];
});

function regionLabel(v?: string) {
  return v ? $t(`kyb.region.${v}`) : dash;
}
/** 个人国籍/居住地用全量 ISO 国家表的显示名（与下拉选项一致） */
function countryLabel(v?: string) {
  return v ? getCountry(v) : dash;
}

interface Group {
  title: string;
  rows: [string, string][];
  /** 组下方的警示提示（如身份验证未开始 / 未通过核实） */
  hint?: { text: string; tone: 'amber' | 'red' };
}

/**
 * 身份验证组下方提示：REQUIRED 未完成验证（琥珀）；ERROR/REJECTED 未通过核实、引导联系客服（红）；
 * 其余无提示。提交按钮的禁用在 index.vue 同条件控制。
 */
const verifyHint = computed<null | { text: string; tone: 'amber' | 'red' }>(
  () => {
    if (kyb.accountType !== 'personal') {
      return null;
    }
    const sumsub = onboarding.guide.sumsubStatus;
    if (sumsub === 'REQUIRED') {
      return { text: $t('kyb.summary.verifyRequiredHint'), tone: 'amber' };
    }
    if (sumsub === 'ERROR' || sumsub === 'REJECTED') {
      return { text: $t('kyb.summary.verifyRejectedHint'), tone: 'red' };
    }
    return null;
  },
);

const groups = computed<Group[]>(() => {
  const d = kyb.draft;
  const isIndividual = kyb.accountType === 'personal';

  const subjectGroup: Group = isIndividual
    ? {
        title: $t('kyb.individual.title'),
        rows: [
          [
            $t('kyb.individual.nationality'),
            countryLabel(d.individualNationality),
          ],
          [$t('kyb.individual.residency'), countryLabel(d.individualResidency)],
          [$t('kyb.individual.address'), d.individualAddress || dash],
          [$t('kyb.individual.website'), d.individualWebsite || dash],
          [$t('kyb.individual.intro'), d.individualIntro || dash],
        ],
      }
    : {
        title: $t('kyb.company.title'),
        rows: [
          [$t('kyb.company.entityName'), d.entityName || dash],
          [$t('kyb.company.entityCode'), d.entityCode || dash],
          [$t('kyb.company.entityTax'), d.entityTax || dash],
          [$t('kyb.company.entityRegion'), regionLabel(d.entityRegion)],
          [$t('kyb.company.entityWebsite'), d.entityWebsite || dash],
          [$t('kyb.company.entityAddress'), d.entityAddress || dash],
          [$t('kyb.company.entityIntro'), d.entityIntro || dash],
        ],
      };

  const verifyGroup: Group = isIndividual
    ? {
        title: $t('kyb.summary.verify'),
        rows: [
          [$t('kyb.verify.statusLabel'), verifyStatusLabel.value],
          // 验证通过后追加 Sumsub 回传身份信息（姓名/证件类型/证件号）
          ...verifyIdentityRows.value,
        ],
        hint: verifyHint.value ?? undefined,
      }
    : {
        title: $t('kyb.summary.files'),
        rows: [...getDictOptions(DictEnum.company_files_type)]
          .sort((a, b) => (a.dictSort ?? 0) - (b.dictSort ?? 0))
          .map((f) => {
            const file = (d.files ?? {})[String(f.value)];
            return [
              `${f.label} *`,
              file ? file.name : $t('kyb.summary.notUploaded'),
            ] as [string, string];
          }),
      };

  return [
    {
      title: $t('kyb.summary.accountType'),
      rows: [
        [
          $t('kyb.summary.accountType'),
          isIndividual
            ? $t('kyb.accountType.individualTitle')
            : $t('kyb.accountType.companyTitle'),
        ],
      ],
    },
    {
      title: $t('kyb.summary.accountBasic'),
      rows: [
        [$t('kyb.basic.tenantName'), d.tenantName || dash],
        [$t('kyb.basic.contactName'), d.contactName || dash],
        [$t('kyb.basic.contactPhone'), d.contactPhone || dash],
        [$t('kyb.basic.contactEmail'), d.contactEmail || dash],
      ],
    },
    subjectGroup,
    verifyGroup,
  ];
});
</script>

<template>
  <div>
    <h2 class="text-foreground mb-6 text-xl font-bold">
      {{ $t('kyb.steps.confirm') }}
    </h2>

    <div class="flex flex-col gap-5">
      <div v-for="group in groups" :key="group.title">
        <div class="text-muted-foreground mb-2 text-xs font-semibold">
          {{ group.title }}
        </div>
        <div class="border-border overflow-hidden rounded-lg border">
          <div
            v-for="(row, idx) in group.rows"
            :key="row[0] + idx"
            class="border-border grid grid-cols-[180px_1fr] gap-4 border-b px-4 py-3 last:border-b-0"
          >
            <div class="text-muted-foreground text-xs">{{ row[0] }}</div>
            <div class="text-foreground break-all text-sm">{{ row[1] }}</div>
          </div>
        </div>
        <!-- 组级警示提示（琥珀：未开始；红：未通过核实） -->
        <div
          v-if="group.hint"
          class="mt-2 rounded-lg border px-4 py-2.5 text-xs"
          :class="
            group.hint.tone === 'red'
              ? 'border-red-200 bg-red-50 text-red-600'
              : 'border-amber-200 bg-amber-50 text-amber-700'
          "
        >
          {{ group.hint.text }}
        </div>
      </div>
    </div>
  </div>
</template>
