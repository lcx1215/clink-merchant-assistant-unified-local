<script setup lang="tsx">
import type { ConnectStripAccountResponse } from '#/api/migration/model';

import { defineComponent, h, reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { cn } from '@vben/utils';

import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  QuestionCircleOutlined,
  SettingOutlined,
  SyncOutlined,
} from '@ant-design/icons-vue';
import {
  Alert,
  Form,
  FormItem,
  InputPassword,
  Spin,
  Tooltip,
} from 'ant-design-vue';

import { connectStripAccount, reviewMigrationData } from '#/api/migration';
import { $t } from '#/locales';

import HowToMigrationModal from '../components/how-to-migration-modal.vue';
import { useMigrationRoute } from './hook';

interface Props {
  taskId?: null | string;
}

const props = defineProps<Props>();

const Card = defineComponent({
  props: {
    title: {
      type: String,
      default: '',
    },
  },
  setup(props, { slots }) {
    return () => (
      <div
        class={cn(
          'flex flex-col items-center justify-center',
          'gap-2 border p-4',
          'rounded-[6px] py-6 shadow-md',
          'relative',
        )}
      >
        {slots.icon?.()}
        <span class="text-lg font-semibold">{props.title}</span>
        <div class="flex flex-col text-center text-[#1a1a1a99]">
          {slots.subtitle?.()}
        </div>
      </div>
    );
  },
});

const { toMigrationIndex, topMigrationPreview, topMigrationProductSelect } =
  useMigrationRoute();

const model = reactive({
  stripeSecretKey: '',
});

const loading = ref(false);

const connectStripeData = ref<ConnectStripAccountResponse | null>(null);
if (props.taskId) {
  connectStripeData.value = {
    accountId: '',
    accountName: '',
    taskId: props.taskId,
  };
}
async function handleSubmit(v: { stripeSecretKey: string }) {
  loading.value = true;
  try {
    const resp = await connectStripAccount({
      stripeSecretKey: v.stripeSecretKey,
    });
    connectStripeData.value = resp;
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

const loadingReview = ref(false);
async function handleReview() {
  loadingReview.value = true;
  const taskId = connectStripeData.value?.taskId;
  if (!taskId) {
    return;
  }
  // 预览数据 + 全部产品
  await reviewMigrationData(taskId, []);
  topMigrationPreview(taskId);

  loadingReview.value = false;
}

function toProductSelect() {
  const taskId = connectStripeData.value?.taskId;
  if (!taskId) {
    return;
  }
  topMigrationProductSelect(taskId);
}

const [Modal, modalApi] = useVbenModal({
  connectedComponent: HowToMigrationModal,
});
</script>

<template>
  <div :class="cn('flex flex-col')">
    <div :class="cn('flex items-center justify-between', 'mb-6')">
      <div :class="cn('flex items-center gap-3')">
        <a-button :icon="h(ArrowLeftOutlined)" @click="toMigrationIndex" />
        <span :class="cn('text-2xl font-bold')">{{
          $t('settings.migration.account.pageTitle')
        }}</span>
      </div>

      <div class="flex items-center gap-3">
        <a-button
          :disabled="!connectStripeData || loadingReview"
          :icon="h(SettingOutlined)"
          @click="toProductSelect"
        >
          {{ $t('settings.migration.account.selectProductBtn') }}
        </a-button>

        <a-button
          type="primary"
          :disabled="!connectStripeData"
          :icon="h(ArrowRightOutlined)"
          :loading="loadingReview"
          @click="handleReview"
        >
          {{ $t('settings.migration.account.reviewBtn') }}
        </a-button>
      </div>
    </div>

    <Alert
      v-if="connectStripeData"
      class="migration-options-alert mb-4 mt-2"
      :message="$t('settings.migration.account.migrationOptions.title')"
      type="info"
      show-icon
    >
      <template #description>
        <div class="flex flex-col gap-2">
          <span>
            {{ $t('settings.migration.account.migrationOptions.one') }}
          </span>
          <span>
            {{ $t('settings.migration.account.migrationOptions.two') }}
          </span>
        </div>
      </template>
    </Alert>

    <!-- 账单添加 -->
    <Spin :spinning="loading">
      <div
        v-if="!connectStripeData"
        :class="cn('flex flex-col', 'rounded-[6px] border px-6 py-6')"
      >
        <!-- title -->
        <div :class="cn('flex items-center gap-3')">
          <span
            class="icon-[bi--stripe] size-[36px]"
            style="color: #625afa"
          ></span>

          <div :class="cn('flex flex-col')">
            <span :class="cn('text-[17px] font-semibold leading-5')">
              {{ $t('settings.migration.account.connectStripe.title') }}
            </span>
            <span :class="cn('text-[#1a1a1a99]')">
              {{ $t('settings.migration.account.connectStripe.desc') }}
            </span>
          </div>
        </div>

        <Form
          class="mt-4"
          layout="vertical"
          :model="model"
          @finish="handleSubmit"
        >
          <FormItem
            :label="$t('settings.migration.account.secretKey.label')"
            name="stripeSecretKey"
            :rules="[{ required: true, message: $t('ui.formRules.required') }]"
          >
            <template #extra>
              <div class="mt-1">
                {{ $t('settings.migration.account.secretKey.extra') }}
              </div>
            </template>

            <InputPassword
              v-model:value="model.stripeSecretKey"
              :placeholder="$t('ui.formRules.required')"
            />
          </FormItem>

          <FormItem>
            <div :class="cn('flex justify-end gap-4')">
              <a-button type="link" @click="modalApi.open()">
                <QuestionCircleOutlined />
                {{ $t('settings.migration.modal.triggerBtn') }}
              </a-button>
              <a-button html-type="submit" type="primary">
                {{ $t('settings.migration.account.connectBtn') }}
              </a-button>
            </div>
          </FormItem>
        </Form>
      </div>
    </Spin>

    <div :class="cn('flex flex-col', 'rounded-[6px] border px-6 py-6', 'mt-6')">
      <!-- title -->
      <div :class="cn('flex items-center gap-3')">
        <div
          :class="
            cn(
              'flex items-center justify-center p-4',
              'rounded-[4px] bg-purple-100/50',
              'size-[36px]',
            )
          "
        >
          <SyncOutlined class="text-[20px]" />
        </div>

        <div :class="cn('flex flex-col')">
          <span :class="cn('text-[17px] font-semibold leading-5')">
            {{ $t('settings.migration.account.dataSync.title') }}
          </span>
          <span :class="cn('text-[#1a1a1a99]')">
            {{ $t('settings.migration.account.dataSync.desc') }}
          </span>
        </div>
      </div>

      <div :class="cn('grid grid-cols-4 gap-4', 'mt-6')">
        <Card :title="$t('settings.migration.account.items.customers')">
          <template #icon>
            <span
              class="icon-[hugeicons--user-group-03]"
              style="width: 2em; height: 2em"
            ></span>
          </template>
          <template #subtitle>
            {{ $t('settings.migration.account.cardSubtitles.customers') }}
          </template>
        </Card>

        <Card :title="$t('settings.migration.account.items.products')">
          <template #icon>
            <span
              class="icon-[fluent-mdl2--product-list]"
              style="width: 2em; height: 2em"
            ></span>
          </template>
          <template #subtitle>
            {{ $t('settings.migration.account.cardSubtitles.products') }}
          </template>
        </Card>

        <Card :title="$t('settings.migration.account.items.subscriptions')">
          <template #icon>
            <span
              class="icon-[fe--sync]"
              style="width: 2em; height: 2em"
            ></span>
          </template>
          <template #subtitle>
            {{ $t('settings.migration.account.cardSubtitles.subscriptions') }}
          </template>
        </Card>

        <Card :title="$t('settings.migration.account.items.paymentMethods')">
          <template #icon>
            <span
              class="icon-[fluent--payment-28-regular]"
              style="width: 2em; height: 2em"
            ></span>
          </template>
          <template #subtitle>
            {{ $t('settings.migration.account.cardSubtitles.paymentMethods') }}
            <Tooltip
              :title="$t('settings.migration.account.items.paymentMethodsNote')"
              placement="top"
            >
              <div
                :class="
                  cn(
                    'rounded-[6px] px-2 py-1',
                    'border border-orange-200 bg-orange-50',
                    'text-orange-600',
                    'flex items-center gap-1',
                    'absolute right-0 top-0',
                    'cursor-pointer',
                  )
                "
              >
                <span class="icon-[ep--warning] size-[14px]"></span>
              </div>
            </Tooltip>
          </template>
        </Card>

        <Card :title="$t('settings.migration.account.items.price')">
          <template #icon>
            <span
              class="icon-[solar--tag-price-broken]"
              style="width: 2em; height: 2em"
            ></span>
          </template>
          <template #subtitle>
            {{ $t('settings.migration.account.cardSubtitles.price') }}
          </template>
        </Card>

        <Card :title="$t('settings.migration.account.items.invoice')">
          <template #icon>
            <span
              class="icon-[stash--billing-info-duotone]"
              style="width: 2em; height: 2em"
            ></span>
          </template>
          <template #subtitle>
            {{ $t('settings.migration.account.cardSubtitles.invoice') }}
          </template>
        </Card>

        <Card :title="$t('settings.migration.account.items.coupons')">
          <template #icon>
            <span
              class="icon-[mdi--coupon-outline]"
              style="width: 2em; height: 2em"
            ></span>
          </template>
          <template #subtitle>
            {{ $t('settings.migration.account.cardSubtitles.coupons') }}
          </template>
        </Card>

        <Card :title="$t('settings.migration.account.items.promotionCodes')">
          <template #icon>
            <span
              class="icon-[lsicon--badge-promotion-outline]"
              style="width: 2em; height: 2em"
            ></span>
          </template>
          <template #subtitle>
            {{ $t('settings.migration.account.cardSubtitles.promotionCodes') }}
          </template>
        </Card>
      </div>

      <Alert
        class="mt-6"
        :message="$t('settings.migration.account.safeAlert.title')"
        :description="$t('settings.migration.account.safeAlert.desc')"
        type="warning"
        show-icon
      />
    </div>

    <Modal />
  </div>
</template>

<style lang="scss">
.migration-options-alert.ant-alert-info {
  background-color: #e6f4ff;
  border: 1px solid #91caff;

  .ant-alert-icon {
    color: #1677ff;
  }
}
</style>
