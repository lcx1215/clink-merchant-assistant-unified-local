<script setup lang="ts">
import type {
  DetailDrawerState,
  MerchantSkillDetail,
  OverviewCard,
  TipsConfig,
} from './type';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { CopyOutlined } from '@ant-design/icons-vue';
import {
  Button,
  Descriptions,
  DescriptionsItem,
  Empty,
  Input,
  message,
  Tag,
  Textarea,
  Tooltip,
} from 'ant-design-vue';

import { useCopy } from '#/utils/hooks';

import { merchantSkillDetail, merchantSkillUpdate } from './api';

const MAX_OVERVIEW_CARDS = 4;

const detail = ref<MerchantSkillDetail>();
const isOverviewEditing = ref(false);
const overviewDrafts = ref<OverviewCard[]>([]);
const overviewSaving = ref(false);
const { copyText } = useCopy();

const [Drawer, drawerApi] = useVbenDrawer({
  class: 'w-[640px]',
  footer: false,
  title: $t('developer.polishSkill.detailTitle'),
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return;
    }
    const data = drawerApi.getData() as DetailDrawerState | undefined;
    if (!data?.skillId) {
      return;
    }
    isOverviewEditing.value = false;
    overviewDrafts.value = [];
    try {
      drawerApi.drawerLoading(true);
      detail.value = await merchantSkillDetail(data.skillId);
    } catch (error) {
      console.error(error);
    } finally {
      drawerApi.drawerLoading(false);
    }
  },
  onClosed() {
    detail.value = undefined;
    isOverviewEditing.value = false;
    overviewDrafts.value = [];
    overviewSaving.value = false;
  },
});

const statusColorMap: Record<string, string> = {
  FAILED: 'error',
  POLISHING: 'processing',
  PUBLISHED: 'success',
  READY: 'blue',
  UNPUBLISHED: 'default',
  UPLOADED: 'warning',
};

const marketplaceStatusSet = new Set(Object.keys(statusColorMap));

const tipsConfig = computed<TipsConfig>(() => {
  const raw = detail.value?.tipsConfigJson;
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw) as TipsConfig;
  } catch {
    return {};
  }
});

const overviewCards = computed<OverviewCard[]>(() => {
  const raw = detail.value?.overviewCardsJson;
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is OverviewCard =>
        typeof item === 'object' &&
        item !== null &&
        ('title' in item || 'description' in item),
    );
  } catch {
    return [];
  }
});

const titleText = computed(() => detail.value?.name || '-');

function handleEditOverview() {
  overviewDrafts.value = overviewCards.value.map((card) => ({
    title: card.title ?? '',
    description: card.description ?? '',
  }));
  isOverviewEditing.value = true;
}

function handleAddOverviewCard() {
  if (overviewDrafts.value.length >= MAX_OVERVIEW_CARDS) {
    return;
  }
  overviewDrafts.value.push({ title: '', description: '' });
}

function handleRemoveOverviewCard(index: number) {
  overviewDrafts.value.splice(index, 1);
}

function handleCancelOverview() {
  overviewDrafts.value = [];
  isOverviewEditing.value = false;
}

async function handleSaveOverview() {
  if (!detail.value || overviewSaving.value) {
    return;
  }
  const cards = overviewDrafts.value
    .map((card) => ({
      title: card.title?.trim() ?? '',
      description: card.description?.trim() ?? '',
    }))
    .filter((card) => card.title || card.description);

  try {
    overviewSaving.value = true;
    detail.value = await merchantSkillUpdate(detail.value.skillId, {
      overviewCardsJson: JSON.stringify(cards),
    });
    overviewDrafts.value = [];
    isOverviewEditing.value = false;
    message.success($t('developer.polishSkill.overviewSaveSuccess'));
  } catch (error) {
    console.error(error);
    message.error($t('developer.polishSkill.overviewSaveFailed'));
  } finally {
    overviewSaving.value = false;
  }
}

function formatNumber(value?: null | number) {
  return new Intl.NumberFormat('en-US').format(value ?? 0);
}

function formatStatus(value?: null | string) {
  if (!value) {
    return '-';
  }
  if (marketplaceStatusSet.has(value)) {
    return $t(`developer.marketplace.status.${value}` as any);
  }
  return value;
}

function getStatusColor(value?: null | string) {
  if (!value) {
    return 'default';
  }
  return statusColorMap[value] ?? 'default';
}
</script>

<template>
  <Drawer :title="titleText">
    <div v-if="detail" :class="cn('flex flex-col gap-5')">
      <section>
        <h3 :class="cn('mb-2 text-sm font-semibold')">
          {{ $t('developer.polishSkill.detailBasic') }}
        </h3>
        <Descriptions
          :column="1"
          bordered
          size="small"
          :label-style="{ width: '150px' }"
        >
          <DescriptionsItem :label="$t('developer.polishSkill.detailSkillId')">
            <code :class="cn('font-mono text-xs')">{{ detail.skillId }}</code>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('developer.uploadDrawer.skillName')">
            {{ detail.name || '-' }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('developer.uploadDrawer.category')">
            {{ detail.category || '-' }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('developer.uploadDrawer.summary')">
            {{ detail.summary || '-' }}
          </DescriptionsItem>

          <DescriptionsItem :label="$t('developer.polishSkill.detailSlug')">
            {{ detail.slug || '-' }}
          </DescriptionsItem>
        </Descriptions>
      </section>

      <section>
        <div :class="cn('mb-2 flex items-center justify-between gap-3')">
          <h3 :class="cn('mb-0 text-sm font-semibold')">
            {{ $t('developer.polishSkill.detailOverview') }}
          </h3>
          <Button
            v-if="!isOverviewEditing"
            v-access:code="['portal:skillmarketplace:edit']"
            size="small"
            @click="handleEditOverview"
          >
            {{ $t('developer.polishSkill.overviewEdit') }}
          </Button>
        </div>

        <div v-if="isOverviewEditing" :class="cn('flex flex-col gap-3')">
          <div :class="cn('flex items-start justify-between gap-3')">
            <p class="text-muted-foreground mb-0 text-xs leading-relaxed">
              {{ $t('developer.polishSkill.overviewEditDescription') }}
            </p>
            <Button
              size="small"
              :disabled="overviewDrafts.length >= MAX_OVERVIEW_CARDS"
              @click="handleAddOverviewCard"
            >
              {{ $t('developer.polishSkill.overviewAdd') }}
            </Button>
          </div>

          <div
            v-if="overviewDrafts.length > 0"
            :class="cn('flex flex-col gap-3')"
          >
            <article
              v-for="(card, index) in overviewDrafts"
              :key="index"
              :class="cn('rounded-md border p-3', 'border-border bg-muted/30')"
            >
              <div :class="cn('mb-3 flex items-center justify-between gap-3')">
                <strong class="text-foreground text-sm">
                  {{
                    $t('developer.polishSkill.overviewCard', {
                      index: index + 1,
                    })
                  }}
                </strong>
                <Button
                  danger
                  size="small"
                  type="text"
                  @click="handleRemoveOverviewCard(index)"
                >
                  {{ $t('developer.polishSkill.overviewRemove') }}
                </Button>
              </div>
              <div :class="cn('flex flex-col gap-3')">
                <label :class="cn('flex flex-col gap-1')">
                  <span class="text-muted-foreground text-xs">
                    {{ $t('developer.polishSkill.overviewCardTitle') }}
                  </span>
                  <Input
                    v-model:value="card.title"
                    :placeholder="
                      $t('developer.polishSkill.overviewCardTitlePlaceholder')
                    "
                  />
                </label>
                <label :class="cn('flex flex-col gap-1')">
                  <span class="text-muted-foreground text-xs">
                    {{ $t('developer.polishSkill.overviewCardDescription') }}
                  </span>
                  <Textarea
                    v-model:value="card.description"
                    :rows="3"
                    :placeholder="
                      $t(
                        'developer.polishSkill.overviewCardDescriptionPlaceholder',
                      )
                    "
                  />
                </label>
              </div>
            </article>
          </div>
          <Empty v-else />

          <div :class="cn('flex justify-end gap-2')">
            <Button :disabled="overviewSaving" @click="handleCancelOverview">
              {{ $t('developer.polishSkill.cancel') }}
            </Button>
            <Button
              type="primary"
              :loading="overviewSaving"
              @click="handleSaveOverview"
            >
              {{ $t('developer.polishSkill.overviewSaveCards') }}
            </Button>
          </div>
        </div>

        <div
          v-else-if="overviewCards.length > 0"
          :class="cn('grid gap-3 sm:grid-cols-2')"
        >
          <article
            v-for="(card, index) in overviewCards"
            :key="`${card.title || 'overview'}-${index}`"
            :class="cn('rounded-md border p-3', 'border-border bg-muted/30')"
          >
            <h4 :class="cn('text-foreground text-sm font-semibold')">
              {{ card.title || '-' }}
            </h4>
            <p
              :class="
                cn('text-muted-foreground mb-0 mt-1 text-xs leading-relaxed')
              "
            >
              {{ card.description || '-' }}
            </p>
          </article>
        </div>
        <Empty v-else />
      </section>

      <section>
        <h3 :class="cn('mb-2 text-sm font-semibold')">
          {{ $t('developer.polishSkill.detailStatus') }}
        </h3>
        <Descriptions
          :column="1"
          bordered
          size="small"
          :label-style="{ width: '150px' }"
        >
          <DescriptionsItem :label="$t('developer.polishSkill.reviewStatus')">
            <Tag :color="getStatusColor(detail.reviewStatus)">
              {{ formatStatus(detail.reviewStatus) }}
            </Tag>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('developer.polishSkill.publishStatus')">
            <Tag :color="getStatusColor(detail.publishStatus)">
              {{ formatStatus(detail.publishStatus) }}
            </Tag>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('developer.uploadDrawer.version')">
            <div :class="cn('flex flex-col gap-1')">
              <span :class="cn('font-mono')">{{
                detail.versionNo || '-'
              }}</span>
              <span :class="cn('text-muted-foreground text-xs')">
                {{ detail.versionNote || '-' }}
              </span>
            </div>
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('developer.polishSkill.detailDownloads')"
          >
            {{ formatNumber(detail.publicDownloadCount) }}
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('developer.polishSkill.detailMerchantDownloads')"
          >
            {{ formatNumber(detail.merchantDownloadCount) }}
          </DescriptionsItem>
        </Descriptions>
      </section>

      <section>
        <h3 :class="cn('mb-2 text-sm font-semibold')">
          {{ $t('developer.polishSkill.detailInstall') }}
        </h3>
        <Descriptions
          :column="1"
          bordered
          size="small"
          :label-style="{ width: '150px' }"
        >
          <DescriptionsItem
            :label="$t('developer.polishSkill.detailInstallCommand')"
          >
            <div :class="cn('flex min-w-0 items-center gap-2')">
              <code :class="cn('min-w-0 flex-1 break-all font-mono text-xs')">
                {{ detail.installCommand || '-' }}
              </code>
              <Tooltip
                v-if="detail.installCommand"
                :title="$t('pages.common.copy')"
              >
                <Button
                  size="small"
                  type="text"
                  @click="copyText(detail.installCommand || '')"
                >
                  <CopyOutlined />
                </Button>
              </Tooltip>
            </div>
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('developer.polishSkill.detailInstallPrompt')"
          >
            {{ detail.installPrompt || '-' }}
          </DescriptionsItem>
        </Descriptions>
      </section>

      <section>
        <h3 :class="cn('mb-2 text-sm font-semibold')">
          {{ $t('developer.polishSkill.detailTips') }}
        </h3>
        <Descriptions
          :column="1"
          bordered
          size="small"
          :label-style="{ width: '150px' }"
        >
          <DescriptionsItem :label="$t('developer.uploadDrawer.enableTips')">
            <Tag :color="tipsConfig.enabled ? 'success' : 'default'">
              {{
                tipsConfig.enabled
                  ? $t('developer.statusActive')
                  : $t('developer.statusDisabled')
              }}
            </Tag>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('developer.uploadDrawer.tipAmounts')">
            <div
              v-if="tipsConfig.amounts?.length"
              :class="cn('flex flex-wrap gap-1')"
            >
              <Tag v-for="amount in tipsConfig.amounts" :key="amount">
                {{ amount }}
              </Tag>
            </div>
            <span v-else>-</span>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('developer.uploadDrawer.tipNote')">
            {{ tipsConfig.note || '-' }}
          </DescriptionsItem>
        </Descriptions>
      </section>

      <section>
        <h3 :class="cn('mb-2 text-sm font-semibold')">
          {{ $t('developer.polishSkill.detailVersions') }}
        </h3>
        <div v-if="detail.versions?.length" :class="cn('flex flex-col gap-2')">
          <div
            v-for="version in detail.versions"
            :key="version.versionId"
            :class="cn('rounded-md border p-3', 'border-border bg-muted/30')"
          >
            <div :class="cn('flex items-center justify-between gap-3')">
              <div :class="cn('min-w-0')">
                <div :class="cn('font-mono text-sm')">
                  {{ version.versionNo }}
                </div>
                <div :class="cn('text-muted-foreground truncate text-xs')">
                  {{ version.versionNote || '-' }}
                </div>
              </div>
              <Tag :color="getStatusColor(version.reviewStatus)">
                {{ formatStatus(version.reviewStatus) }}
              </Tag>
            </div>
            <div
              :class="
                cn('text-muted-foreground mt-2 break-all font-mono text-xs')
              "
            >
              {{ version.versionId }}
            </div>
          </div>
        </div>
        <Empty v-else />
      </section>
    </div>
  </Drawer>
</template>
