<script setup lang="ts">
import type { KycStatus } from '#/api/portal/kyb/model';
import type { IndividualInfo } from '#/api/settings/company';

import { computed, onMounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Card, Descriptions, DescriptionsItem, Tag } from 'ant-design-vue';

import { kycStatusToSumsub } from '#/api/portal/kyb';
import { getIndividualInfo } from '#/api/settings/company';
import { SectionTitle } from '#/components/common/index.js';
import { getCountry } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';

import CompanySkeleton from './company-skeleton.vue';

const info = ref<IndividualInfo | null>(null);
const loading = ref(true);

onMounted(async () => {
  // 预热证件类型字典，避免数据回来后标签先显 dash 再变文案的闪烁
  getDictOptions(DictEnum.sumsub_id_doc_type);
  try {
    info.value = await getIndividualInfo();
  } catch (error) {
    console.error('个人主体信息加载失败', error);
  } finally {
    loading.value = false;
  }
});

const dash = '—';

/** 国家码 → 显示名（复用 utils/country 的 getCountry，未匹配回显原码；空值显 dash） */
function countryLabel(code?: string) {
  return code ? getCountry(code) : dash;
}

/**
 * 证件类型 → 可读文案：取后端字典 sumsub_id_doc_type（中英随站点语言），与 KYB 开户向导口径一致。
 * 字典尚未加载完成时先显 dash（避免「先显原始 code 再变标签」的闪烁）；已加载但未命中才回退原始 code。
 */
function idTypeLabel(type?: string) {
  if (!type) return dash;
  const options = getDictOptions(DictEnum.sumsub_id_doc_type);
  if (options.length === 0) return dash;
  return options.find((o) => o.value === type)?.label ?? type;
}

/**
 * 状态枚举 → 本地化文案：复用 Sumsub 验证态文案（kyb.verify.status.*），经 kycStatusToSumsub
 * 把后端 KycStatus 映射到展示态，与确认页口径一致；空值显 dash。kycStatus / sumsubStatus 共用。
 */
function statusLabel(status?: string) {
  return status
    ? $t(`kyb.verify.status.${kycStatusToSumsub(status as KycStatus)}`)
    : dash;
}

/**
 * 状态 → Tag 颜色：通过绿、被拒/异常红、需重试橙、审核中蓝、未开始/未知中性。
 * kycStatus 与 sumsubStatus 枚举一致（KycStatus），共用此映射。
 */
function statusColor(status?: string) {
  switch (status) {
    case 'ERROR':
    case 'REJECTED': {
      return 'error';
    }
    case 'RETRY': {
      return 'warning';
    }
    case 'REVIEW': {
      return 'processing';
    }
    case 'VERIFIED': {
      return 'success';
    }
    // REQUIRED / 空 / 未知：中性
    default: {
      return 'default';
    }
  }
}

/** General 分区：纯文本字段（标签 + 值） */
const generalRows = computed<[string, string][]>(() => {
  const d = info.value;
  return [
    [
      $t('settings.company.individual.legalName'),
      d?.sumsubApplicantName || dash,
    ],
    [$t('settings.company.individual.idType'), idTypeLabel(d?.sumsubIdDocType)],
    [$t('settings.company.individual.address'), d?.individualAddress || dash],
    [
      $t('settings.company.individual.nationality'),
      countryLabel(d?.individualNationality),
    ],
    [
      $t('settings.company.individual.residenceCountry'),
      countryLabel(d?.individualResidency),
    ],
    [
      $t('settings.company.individual.officialWebsite'),
      d?.individualWebsite || dash,
    ],
    [
      $t('settings.company.individual.businessIntroduction'),
      d?.individualIntro || dash,
    ],
  ];
});

/** Contact 分区 */
const contactRows = computed<[string, string][]>(() => {
  const d = info.value;
  return [
    [$t('settings.company.individual.userEmail'), d?.contactEmail || dash],
    [$t('settings.company.individual.name'), d?.contactName || dash],
    [$t('settings.company.individual.contactNumber'), d?.contactPhone || dash],
  ];
});
</script>

<template>
  <div
    v-if="info"
    id="individual-page"
    class="container mb-10 mt-6 flex flex-col gap-6"
  >
    <!-- General -->
    <div class="flex flex-col gap-2">
      <SectionTitle>{{ $t('settings.company.general') }}</SectionTitle>
      <Card size="small" :bordered="false">
        <Descriptions class="mt-3">
          <DescriptionsItem
            v-for="[label, value] in generalRows"
            :key="label"
            :label="label"
          >
            {{ value }}
          </DescriptionsItem>
          <!-- 开户类型 / 认证状态：带标签强调 -->
          <DescriptionsItem
            :label="$t('settings.company.individual.accountType')"
          >
            <Tag color="processing">
              {{ $t('settings.company.individual.accountTypeIndividual') }}
            </Tag>
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('settings.company.individual.verificationStatus')"
          >
            <Tag :color="statusColor(info.kycStatus)">
              {{ statusLabel(info.kycStatus) }}
            </Tag>
          </DescriptionsItem>
        </Descriptions>
      </Card>
    </div>

    <!-- Contact -->
    <div class="flex flex-col gap-2">
      <SectionTitle>{{ $t('settings.company.contact') }}</SectionTitle>
      <Card size="small" :bordered="false">
        <Descriptions class="mt-3">
          <DescriptionsItem
            v-for="[label, value] in contactRows"
            :key="label"
            :label="label"
          >
            {{ value }}
          </DescriptionsItem>
        </Descriptions>
      </Card>
    </div>

    <!-- Identity Verification -->
    <div class="flex flex-col gap-2">
      <SectionTitle>
        {{ $t('settings.company.individual.identityVerification') }}
      </SectionTitle>
      <Card size="small" :bordered="false">
        <Descriptions class="mt-3">
          <DescriptionsItem
            :label="$t('settings.company.individual.verificationProvider')"
          >
            Sumsub
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('settings.company.individual.identityStatus')"
          >
            <Tag :color="statusColor(info.sumsubStatus)">
              {{ statusLabel(info.sumsubStatus) }}
            </Tag>
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('settings.company.individual.accountOpeningStatus')"
          >
            <Tag :color="statusColor(info.kycStatus)">
              {{ statusLabel(info.kycStatus) }}
            </Tag>
          </DescriptionsItem>
        </Descriptions>
      </Card>
    </div>
  </div>

  <!-- 加载中复用企业骨架屏（结构相近）；加载失败（info 为空）也落到骨架，避免空白 -->
  <CompanySkeleton v-else class="container" />
</template>

<style lang="scss">
#individual-page {
  .ant-descriptions-item {
    &-label {
      @apply min-w-[160px] text-sm font-bold text-[#353A44];
    }

    &-content {
      @apply text-sm text-[#353A44];
    }
  }
}
</style>
