<script setup lang="tsx">
import type { PreviewData } from '#/api/migration/model';

import { defineComponent, h, onMounted, ref } from 'vue';

import { cn } from '@vben/utils';

import {
  ArrowLeftOutlined,
  HistoryOutlined,
  InfoCircleOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons-vue';
import { Alert, Modal, Skeleton, Space, Tooltip } from 'ant-design-vue';

import { confirmMigration, dataCollectStep2 } from '#/api/migration';
import { $t } from '#/locales';
import { flagUrl } from '#/utils/country';

import { useMigrationRoute } from './hook';

interface Props {
  taskId: string;
}

const props = defineProps<Props>();

const supportCurrencyList = [
  { value: 'USD', countryCode: 'US' },
  { value: 'EUR', countryCode: 'EU' },
  { value: 'JPY', countryCode: 'JP' },
  { value: 'GBP', countryCode: 'GB' },
  { value: 'AUD', countryCode: 'AU' },
  { value: 'CAD', countryCode: 'CA' },
  { value: 'CNY', countryCode: 'CN' },
  { value: 'HKD', countryCode: 'HK' },
  { value: 'SGD', countryCode: 'SG' },
  { value: 'KRW', countryCode: 'KR' },
  { value: 'AED', countryCode: 'AE' },
].map((item) => ({
  ...item,
  flagUrl: `${flagUrl(item.countryCode)}`,
}));

const Card = defineComponent({
  props: {
    title: {
      type: String,
      default: '',
    },
    subTitle: {
      type: String,
      default: '',
    },
    count: {
      type: Number,
      default: 0,
    },
    unit: {
      type: String,
      default: '',
    },
  },
  setup(props, { slots }) {
    const { title, subTitle, count, unit } = props;

    return () => (
      <div
        class={cn(
          'flex flex-col',
          'rounded-[6px] border-[2px] px-6 py-4',
          'hover:border-primary bg-gray-50/30',
        )}
      >
        <div class={cn('flex items-center justify-between')}>
          <div class={cn('flex items-center gap-3')}>
            {slots?.icon?.()}

            <div class={cn('flex flex-col')}>
              <span class={'text-[16px] font-semibold leading-[24px]'}>
                {title}
                {slots?.titleExtra?.()}
              </span>
              <span class={'text-[13px] text-[#1a1a1a90]'}>{subTitle}</span>
            </div>
          </div>
          <div class={cn('flex flex-col items-end')}>
            <span class={'text-[18px] font-bold'}>{count}</span>
            <span class={'text-[13px] text-[#1a1a1a90]'}>{unit}</span>
          </div>
        </div>
        {slots?.bottomExtra?.()}
      </div>
    );
  },
});

function handleStartMigration() {
  Modal.confirm({
    title: $t('settings.migration.preview.modalStart.title'),
    icon: <HistoryOutlined />,
    content: $t('settings.migration.preview.modalStart.content'),
    okText: $t('settings.migration.preview.modalStart.ok'),
    cancelText: $t('settings.migration.preview.modalStart.cancel'),
    centered: true,
    async onOk() {
      await confirmMigration({ taskId: props.taskId });
      topMigrationMonitor(props.taskId);
    },
  });
}

const previewData = ref<PreviewData | undefined>();
onMounted(async () => {
  const resp = await dataCollectStep2(props.taskId);
  console.log(resp);
  previewData.value = resp;
});

const { toMigrationIndex, topMigrationMonitor } = useMigrationRoute();
</script>

<template>
  <div v-if="previewData" :class="cn('flex flex-col')">
    <div :class="cn('flex items-center justify-between', 'mb-6')">
      <div :class="cn('flex items-center gap-2')">
        <span :class="cn('text-xl font-bold')">{{
          $t('settings.migration.preview.pageTitle')
        }}</span>
        <span :class="cn('text-[#1a1a1a99]')">
          ({{ previewData.accountId }})
        </span>
      </div>
    </div>
    <div :class="cn('grid grid-cols-2 gap-4')">
      <Card
        :title="$t('settings.migration.preview.cards.customers.title')"
        :sub-title="$t('settings.migration.preview.cards.customers.subTitle')"
        :count="previewData.customersNum"
        :unit="$t('settings.migration.preview.cards.customers.unit')"
      >
        <template #icon>
          <span
            class="icon-[material-symbols--group-outline] size-[36px]"
          ></span>
        </template>
      </Card>

      <Card
        :title="$t('settings.migration.preview.cards.subscriptions.title')"
        :sub-title="
          $t('settings.migration.preview.cards.subscriptions.subTitle')
        "
        :count="previewData.subscriptionsNum"
        :unit="$t('settings.migration.preview.cards.subscriptions.unit')"
      >
        <template #icon>
          <span
            class="icon-[streamline--subscription-cashflow] size-[32px] text-green-500"
          ></span>
        </template>
      </Card>

      <Card
        class="h-fit"
        :title="$t('settings.migration.preview.cards.products.title')"
        :sub-title="$t('settings.migration.preview.cards.products.subTitle')"
        :count="previewData.productsNum"
        :unit="$t('settings.migration.preview.cards.products.unit')"
      >
        <template #icon>
          <span
            class="icon-[ant-design--product-outlined] size-[36px] text-purple-500"
          ></span>
        </template>
      </Card>

      <Card
        class="h-fit"
        :title="$t('settings.migration.preview.cards.prices.title')"
        :sub-title="$t('settings.migration.preview.cards.prices.subTitle')"
        :count="previewData.pricesNum"
        :unit="$t('settings.migration.preview.cards.prices.unit')"
      >
        <template #icon>
          <span class="icon-[solar--tag-price-broken] size-[36px]"></span>
        </template>
      </Card>

      <Card
        :title="$t('settings.migration.preview.cards.paymentMethods.title')"
        :sub-title="
          $t('settings.migration.preview.cards.paymentMethods.subTitle')
        "
        :count="previewData.paymentMethodsNum"
        :unit="$t('settings.migration.preview.cards.paymentMethods.unit')"
      >
        <template #icon>
          <span
            class="icon-[fluent--payment-16-regular] size-[36px] text-orange-500"
          ></span>
        </template>
        <template #titleExtra>
          <Tooltip
            :title="$t('settings.migration.account.items.paymentMethodsNote')"
          >
            <InfoCircleOutlined class="ml-2 text-orange-500" />
          </Tooltip>
        </template>
      </Card>

      <Card
        class="h-fit"
        :title="$t('settings.migration.preview.cards.invoices.title')"
        :sub-title="$t('settings.migration.preview.cards.invoices.subTitle')"
        :count="previewData.invoicesNum"
        :unit="$t('settings.migration.preview.cards.invoices.unit')"
      >
        <template #icon>
          <span class="icon-[stash--billing-info] size-[36px]"></span>
        </template>
      </Card>

      <Card
        class="h-fit"
        :title="$t('settings.migration.preview.cards.promotionCode.title')"
        :sub-title="
          $t('settings.migration.preview.cards.promotionCode.subTitle')
        "
        :count="previewData.promotionCodesNum"
        :unit="$t('settings.migration.preview.cards.promotionCode.unit')"
      >
        <template #icon>
          <span
            class="icon-[lsicon--badge-promotion-outline] size-[36px]"
          ></span>
        </template>
      </Card>

      <Card
        class="h-fit"
        :title="$t('settings.migration.preview.cards.coupons.title')"
        :sub-title="$t('settings.migration.preview.cards.coupons.subTitle')"
        :count="previewData.couponsNum"
        :unit="$t('settings.migration.preview.cards.coupons.unit')"
      >
        <template #icon>
          <span class="icon-[icon-park--coupon] size-[36px]"></span>
        </template>
      </Card>
    </div>

    <div :class="cn('flex flex-col', 'rounded-[6px] p-4', 'mt-6 border-[2px]')">
      <Alert type="warning">
        <template #message>
          {{ $t('settings.migration.preview.currencyNotice.title') }}
        </template>
        <template #description>
          <div>
            {{ $t('settings.migration.preview.currencyNotice.desc') }}
          </div>
          <div :class="cn('grid grid-cols-6 gap-2', 'mt-2')">
            <div
              :class="cn('flex items-center gap-2')"
              v-for="currency in supportCurrencyList"
              :key="currency.value"
            >
              <img
                :src="currency.flagUrl"
                :class="cn('h-4 w-5 border-[1px]')"
              />
              <span class="font-semibold underline">{{ currency.value }}</span>
            </div>
          </div>
        </template>
      </Alert>

      <div :class="cn('flex items-center gap-2', 'mt-4')">
        <div :class="cn('h-[24px] w-[6px] rounded-full', 'bg-blue-500')"></div>
        <span :class="cn('text-[18px] font-semibold')">{{
          $t('settings.migration.preview.estimatedTimeline')
        }}</span>
      </div>

      <div :class="cn('mt-4 flex flex-col', 'ml-6')">
        <div :class="cn('flex justify-between')">
          <div :class="cn('flex flex-col')">
            <span :class="cn('text-[16px] font-semibold')">
              {{ $t('settings.migration.preview.migrationDuration') }}
            </span>
            <div :class="cn('flex flex-col', 'text-[#1a1a1a99]')">
              <span>{{ $t('settings.migration.preview.basedOn') }}</span>
              <span>{{
                $t('settings.migration.preview.estimatedCompletion')
              }}</span>
            </div>
          </div>

          <span :class="cn('text-[16px] font-semibold')">
            ~{{ previewData.migrationTotalTime }} minutes
          </span>
        </div>

        <div
          :class="
            cn('flex flex-col', 'mt-2', 'text-[#1a1a1a]/75', 'text-[16px]')
          "
        >
          <div :class="cn('flex items-center justify-between')">
            <span>{{ $t('settings.migration.preview.dataProcessing') }}</span>
            <span>~{{ previewData.dataEstimatedTime }} min</span>
          </div>

          <div :class="cn('flex items-center justify-between')">
            <span>{{
              $t('settings.migration.preview.validationVerification')
            }}</span>
            <span>~{{ previewData.validationEstimatedTime }} min</span>
          </div>
        </div>
      </div>
    </div>

    <div :class="cn('flex items-center justify-between', 'mt-6')">
      <a-button :icon="h(ArrowLeftOutlined)" @click="toMigrationIndex">
        {{ $t('settings.migration.preview.backToSetup') }}
      </a-button>
      <Space>
        <!-- <a-button :icon="h(DownloadOutlined)">
          {{ $t('settings.migration.preview.exportSummary') }}
        </a-button> -->

        <a-button
          type="primary"
          :icon="h(PlayCircleOutlined)"
          @click="handleStartMigration"
        >
          {{ $t('settings.migration.preview.startMigration') }}
        </a-button>
      </Space>
    </div>
  </div>
  <div v-else :class="cn('flex flex-col gap-10')">
    <Skeleton active />
    <Skeleton active />
    <Skeleton active />
  </div>
</template>
