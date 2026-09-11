<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';
import type { Dayjs } from 'dayjs';

import type { SubscriptionInfo, TestClockInfo } from '#/api/subscription/model';

import { computed, nextTick, onMounted, ref } from 'vue';

import { useAccess } from '@vben/access';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { formatDate, getPopupContainer } from '@vben/utils';

import {
  Button,
  DatePicker,
  Empty,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Select,
  Spin,
  Tag,
} from 'ant-design-vue';
import dayjs from 'dayjs';
import utcPlugin from 'dayjs/plugin/utc';

import {
  subscriptionInfo,
  subscriptionList,
  testClockAdvance,
  testClockComplete,
  testClockCreate,
  testClockDetail,
  testClockList,
} from '#/api/subscription';
import { LocalTimeTooltip } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';
import { renderDict } from '#/utils/render';

import { JSONParse } from '../product/helper';
import { Events } from './info-components';

dayjs.extend(utcPlugin);

const ADVANCE_TIME_FORMAT = 'YYYY-MM-DD HH:mm';
const CLOCK_TIME_FORMAT = 'YYYY-MM-DD HH:mm:ss';

const { hasAccessByCodes } = useAccess();

const clocksLoading = ref(false);
const clocks = ref<TestClockInfo[]>([]);

const detailLoading = ref(false);
const selectedClock = ref<TestClockInfo>();
const selectedSubscription = ref<SubscriptionInfo>();
const eventRef = ref<InstanceType<typeof Events>>();

const createModalOpen = ref(false);
const createFormRef = ref<FormInstance>();
const createLoading = ref(false);
const subscriptionOptionsLoading = ref(false);
const availableSubscriptions = ref<SubscriptionInfo[]>([]);
const createForm = ref({
  name: '',
  subscriptionId: undefined as string | undefined,
});

const advanceLoading = ref(false);
const completeLoading = ref(false);
const advanceTargetTime = ref<Dayjs>();

const canQuery = computed(() =>
  hasAccessByCodes(['subscription:testclock:query']),
);

const canCreate = computed(() =>
  hasAccessByCodes(['subscription:testclock:create']),
);

const canAdvance = computed(() => {
  return (
    hasAccessByCodes(['subscription:testclock:advance']) &&
    selectedClock.value?.status === 'READY'
  );
});

const canComplete = computed(() => {
  return (
    hasAccessByCodes(['subscription:testclock:complete']) &&
    ['FAILED', 'READY'].includes(selectedClock.value?.status ?? '')
  );
});

const elapsedText = computed(() => {
  if (!selectedClock.value) {
    return $t('subscriptions.simulation.notAdvanced');
  }
  const currentTime = dayjs(selectedClock.value.frozenTime).valueOf();
  const startTime = parseClockCreateTime(selectedClock.value.createTime);
  if (!Number.isFinite(currentTime) || !Number.isFinite(startTime)) {
    return $t('subscriptions.simulation.notAdvanced');
  }
  const elapsedMs = Math.max(currentTime - startTime, 0);
  const elapsedDays = Math.floor(elapsedMs / (1000 * 60 * 60 * 24));
  const elapsedHours = Math.floor(
    (elapsedMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
  );
  if (elapsedDays <= 0 && elapsedHours <= 0) {
    return $t('subscriptions.simulation.notAdvanced');
  }
  let text = $t('subscriptions.simulation.advancedPrefix');
  if (elapsedDays > 0) {
    text += `${elapsedDays} ${$t('subscriptions.simulation.day')} `;
  }
  if (elapsedHours > 0) {
    text += `${elapsedHours} ${$t('subscriptions.simulation.hour')}`;
  }
  return text.trim();
});

function getClockStatusColor(status?: string) {
  switch (status) {
    case 'ADVANCING': {
      return 'processing';
    }
    case 'COMPLETED': {
      return 'default';
    }
    case 'FAILED': {
      return 'error';
    }
    case 'READY': {
      return 'blue';
    }
    default: {
      return 'default';
    }
  }
}

function formatTime(value?: number | string): string {
  if (!value) {
    return '-';
  }
  return String(formatDate(value, CLOCK_TIME_FORMAT));
}

function formatUtcTime(value?: number | string) {
  if (!value) {
    return '-';
  }
  if (typeof value === 'number') {
    return dayjs.utc(value).format(CLOCK_TIME_FORMAT);
  }
  if (/^\d+$/.test(value)) {
    return dayjs.utc(Number(value)).format(CLOCK_TIME_FORMAT);
  }
  return dayjs.utc(value).format(CLOCK_TIME_FORMAT);
}

function parseClockCreateTime(value?: number | string) {
  if (value === undefined || value === null || value === '') {
    return Number.NaN;
  }
  if (typeof value === 'number') {
    return dayjs(value).valueOf();
  }
  if (/^\d+$/.test(value)) {
    return dayjs(Number(value)).valueOf();
  }
  return dayjs.utc(value).valueOf();
}

function toUtcWallClock(value: Dayjs) {
  return dayjs
    .utc()
    .year(value.year())
    .month(value.month())
    .date(value.date())
    .hour(value.hour())
    .minute(value.minute())
    .second(value.second())
    .millisecond(value.millisecond());
}

function getAdvanceMinTime() {
  return dayjs.utc(Number(selectedClock.value?.frozenTime)).add(1, 'minute');
}

function getAdvanceMaxTime() {
  return dayjs
    .utc(Number(selectedClock.value?.frozenTime))
    .add(2, 'month')
    .add(1, 'minute');
}

function disabledAdvanceDateTime(current: Dayjs) {
  if (!selectedClock.value?.frozenTime) {
    return false;
  }
  const currentDate = toUtcWallClock(current).startOf('day');
  return (
    currentDate.isBefore(getAdvanceMinTime().startOf('day')) ||
    currentDate.isAfter(getAdvanceMaxTime().startOf('day'))
  );
}

function disabledAdvanceTime(current: Dayjs | null) {
  if (!current || !selectedClock.value?.frozenTime) {
    return {};
  }
  const selectedTime = toUtcWallClock(current);
  const minTime = getAdvanceMinTime();
  const maxTime = getAdvanceMaxTime();

  const currentDate = selectedTime.format('YYYY-MM-DD');
  const minDate = minTime.format('YYYY-MM-DD');
  const maxDate = maxTime.format('YYYY-MM-DD');

  const hours = () => {
    if (currentDate === minDate && currentDate === maxDate) {
      return [
        ...Array.from({ length: minTime.hour() }, (_, index) => index),
        ...Array.from(
          { length: 23 - maxTime.hour() },
          (_, index) => maxTime.hour() + index + 1,
        ),
      ];
    }
    if (currentDate === minDate) {
      return Array.from({ length: minTime.hour() }, (_, index) => index);
    }
    if (currentDate === maxDate) {
      return Array.from(
        { length: 23 - maxTime.hour() },
        (_, index) => maxTime.hour() + index + 1,
      );
    }
    return [];
  };

  const minutes = (selectedHour: number) => {
    if (currentDate === minDate && selectedHour === minTime.hour()) {
      return Array.from({ length: minTime.minute() }, (_, index) => index);
    }
    if (currentDate === maxDate && selectedHour === maxTime.hour()) {
      return Array.from(
        { length: 59 - maxTime.minute() },
        (_, index) => maxTime.minute() + index + 1,
      );
    }
    return [];
  };

  return {
    disabledHours: hours,
    disabledMinutes: minutes,
  };
}

function handleAdvanceTargetTimeChange(value: Dayjs | null | string) {
  const parsedValue = value ? dayjs(value) : undefined;
  advanceTargetTime.value = parsedValue
    ? toUtcWallClock(parsedValue)
    : undefined;
}

function getPlanLabel(subscription?: SubscriptionInfo) {
  const recurringDetails = JSONParse(
    subscription?.remotePriceSnapshotVo?.recurringDetails as string,
  );
  const interval = recurringDetails.interval;
  const intervalCount = Number(recurringDetails.interval_count ?? 1);
  if (interval === 'month' && intervalCount === 1) {
    return $t('subscriptions.simulation.planMonthly');
  }
  if (interval === 'month' && intervalCount === 3) {
    return $t('subscriptions.simulation.planQuarterly');
  }
  if (interval === 'quarter' && intervalCount === 1) {
    return $t('subscriptions.simulation.planQuarterly');
  }
  if (interval === 'half_year' && intervalCount === 1) {
    return $t('subscriptions.simulation.planHalfYearly');
  }
  if (interval === 'year' && intervalCount === 1) {
    return $t('subscriptions.simulation.planYearly');
  }
  switch (interval) {
    case 'custom': {
      return $t('subscriptions.simulation.everyDay', [intervalCount]);
    }
    case 'day': {
      return $t('subscriptions.simulation.everyDay', [intervalCount]);
    }
    case 'half_year': {
      return $t('subscriptions.simulation.everyHalfYear', [intervalCount]);
    }
    case 'month': {
      return $t('subscriptions.simulation.everyMonth', [intervalCount]);
    }
    case 'quarter': {
      return $t('subscriptions.simulation.everyQuarter', [intervalCount]);
    }
    case 'week': {
      return $t('subscriptions.simulation.everyWeek', [intervalCount]);
    }
    case 'year': {
      return $t('subscriptions.simulation.everyYear', [intervalCount]);
    }
    default: {
      return '-';
    }
  }
}

function getPriceLabel(subscription?: SubscriptionInfo) {
  const unitAmount = subscription?.remotePriceSnapshotVo?.unitAmount;
  const currency = subscription?.remotePriceSnapshotVo?.currency;
  if (unitAmount === undefined || !currency) {
    return '-';
  }
  const amount = Number(unitAmount);
  if (!Number.isFinite(amount)) {
    return '-';
  }
  return `${formatCurrencyAmount(amount, currency)} ${currency}`;
}

async function loadClocks() {
  if (!canQuery.value) {
    return;
  }
  clocksLoading.value = true;
  try {
    const resp = await testClockList();
    clocks.value = resp;
  } finally {
    clocksLoading.value = false;
  }
}

async function openClockDetail(clockId: string) {
  detailLoading.value = true;
  try {
    const clock = await testClockDetail(clockId);
    selectedClock.value = clock;
    selectedSubscription.value = await subscriptionInfo(clock.subscriptionId);
    advanceTargetTime.value = dayjs.utc(Number(clock.frozenTime)).add(1, 'day');
  } finally {
    detailLoading.value = false;
  }
}

function backToList() {
  selectedClock.value = undefined;
  selectedSubscription.value = undefined;
  advanceTargetTime.value = undefined;
}

async function openCreateModal() {
  createForm.value = {
    name: '',
    subscriptionId: undefined,
  };
  createModalOpen.value = true;
  subscriptionOptionsLoading.value = true;
  try {
    const resp = await subscriptionList(
      {
        pageNum: 1,
        pageSize: 200,
      },
      {
        timeout: 20_000,
      },
    );
    const boundIds = new Set(clocks.value.map((item) => item.subscriptionId));
    availableSubscriptions.value = resp.rows.filter(
      (item) => !boundIds.has(item.subscriptionId),
    );
  } finally {
    subscriptionOptionsLoading.value = false;
  }
}

async function handleCreate() {
  await createFormRef.value?.validate();
  createLoading.value = true;
  try {
    const resp = await testClockCreate({
      name: createForm.value.name.trim(),
      subscriptionId: createForm.value.subscriptionId!,
    });
    createModalOpen.value = false;
    await loadClocks();
    await openClockDetail(resp.clockId);
  } finally {
    createLoading.value = false;
  }
}

async function handleAdvance() {
  if (!selectedClock.value || !advanceTargetTime.value) {
    return;
  }
  const targetTime = toUtcWallClock(advanceTargetTime.value);
  const maxTime = getAdvanceMaxTime();
  if (targetTime.isAfter(maxTime)) {
    message.warning($t('subscriptions.simulation.advanceLimitWarning'));
    return;
  }
  advanceLoading.value = true;
  try {
    await testClockAdvance(selectedClock.value.clockId, {
      targetFrozenTime: targetTime.valueOf(),
    });
    await loadClocks();
    await openClockDetail(selectedClock.value.clockId);
    await nextTick();
    eventRef.value?.rotation?.();
  } finally {
    advanceLoading.value = false;
  }
}

function confirmComplete() {
  if (!selectedClock.value) {
    return;
  }
  Modal.confirm({
    title: $t('subscriptions.simulation.completeConfirmTitle'),
    content: $t('subscriptions.simulation.completeConfirmContent'),
    okButtonProps: { danger: true },
    async onOk() {
      completeLoading.value = true;
      try {
        await testClockComplete(selectedClock.value!.clockId);
        backToList();
        await loadClocks();
      } finally {
        completeLoading.value = false;
      }
    },
  });
}

onMounted(() => {
  if (canQuery.value) {
    loadClocks();
  }
});
</script>

<template>
  <div class="subscription-simulation">
    <Spin :spinning="clocksLoading || detailLoading">
      <template v-if="!selectedClock">
        <div class="rounded-2xl bg-[#fff5f4] px-8 py-9">
          <div class="mb-2 text-[22px] font-bold">
            {{ $t('subscriptions.simulation.title') }}
          </div>
          <div class="mb-5 max-w-[900px] text-sm leading-6 text-[#6b7280]">
            {{ $t('subscriptions.simulation.description') }}
          </div>
          <Button v-if="canCreate" type="primary" @click="openCreateModal">
            {{ $t('subscriptions.simulation.newClock') }}
          </Button>
        </div>

        <div v-if="clocks.length > 0" class="mt-6 grid gap-4 xl:grid-cols-2">
          <div
            v-for="clock in clocks"
            :key="clock.clockId"
            class="cursor-pointer rounded-2xl border border-[#e5e7eb] bg-white p-6 transition hover:border-[#f5817b] hover:shadow-[0_4px_20px_rgba(245,129,123,0.08)]"
            @click="openClockDetail(clock.clockId)"
          >
            <div class="mb-3 flex items-start justify-between gap-3">
              <div class="text-[16px] font-semibold text-[#1f2937]">
                {{ clock.name }}
              </div>
              <Tag :color="getClockStatusColor(clock.status)">
                {{ clock.status }}
              </Tag>
            </div>
            <div class="mb-2 text-sm text-[#6b7280]">
              🕐 {{ $t('subscriptions.simulation.currentTime') }}:
              <LocalTimeTooltip :value="formatUtcTime(clock.frozenTime)" />
            </div>
            <div class="text-xs leading-5 text-[#6b7280]">
              <div>
                {{ $t('subscriptions.simulation.eventCount') }}:
                {{ clock.eventCount ?? 0 }}
              </div>
            </div>
          </div>
        </div>

        <Empty
          v-else
          class="mt-10 rounded-2xl border border-dashed border-[#e5e7eb] bg-white py-16"
          :description="$t('subscriptions.simulation.empty')"
        />
      </template>

      <template v-else>
        <div
          class="mb-4 inline-flex cursor-pointer items-center gap-1 text-sm text-[#6b7280] hover:text-[#f5817b]"
          @click="backToList"
        >
          <span>←</span>
          <span>{{ $t('subscriptions.simulation.backToList') }}</span>
        </div>

        <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div class="flex flex-wrap items-center gap-3">
            <div class="text-[24px] font-bold text-[#111827]">
              {{ selectedClock.name }}
            </div>
            <Tag color="blue">
              {{ elapsedText }}
            </Tag>
          </div>
          <Button
            v-if="canComplete"
            danger
            :loading="completeLoading"
            @click="confirmComplete"
          >
            {{ $t('subscriptions.simulation.complete') }}
          </Button>
        </div>

        <div
          class="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e5e7eb] bg-white px-6 py-5"
        >
          <div class="flex items-center gap-4">
            <div
              class="flex size-12 items-center justify-center rounded-full bg-[#fff5f4] text-xl"
            >
              🕐
            </div>
            <div>
              <div class="text-xs text-[#6b7280]">
                {{ $t('subscriptions.simulation.currentTime') }}
              </div>
              <div class="text-lg font-bold text-[#111827]">
                <LocalTimeTooltip
                  :value="formatUtcTime(selectedClock.frozenTime)"
                />
              </div>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm text-[#6b7280]">
              {{ $t('subscriptions.simulation.advanceTo') }}
            </span>
            <DatePicker
              v-model:value="advanceTargetTime"
              :disabled-date="disabledAdvanceDateTime"
              :disabled-time="disabledAdvanceTime"
              :disabled="!canAdvance"
              :format="ADVANCE_TIME_FORMAT"
              :get-popup-container="getPopupContainer"
              show-time
              @change="handleAdvanceTargetTimeChange"
            />
            <Button
              type="primary"
              :disabled="!canAdvance"
              :loading="advanceLoading"
              @click="handleAdvance"
            >
              {{ $t('subscriptions.simulation.advance') }}
            </Button>
          </div>
        </div>

        <Events
          ref="eventRef"
          v-if="selectedSubscription"
          :key="selectedSubscription.subscriptionId"
          class="mb-6"
          :subscription-id="selectedSubscription.subscriptionId"
        />

        <div class="rounded-2xl border border-[#e5e7eb] bg-white px-6 py-5">
          <div class="mb-4 text-[16px] font-semibold text-[#111827]">
            {{ $t('subscriptions.simulation.boundSubscription') }}
          </div>
          <Empty
            v-if="!selectedSubscription"
            :description="$t('subscriptions.simulation.noBoundSubscription')"
          />
          <table v-else class="w-full text-sm">
            <thead>
              <tr class="border-b border-[#f3f4f6] text-left text-[#6b7280]">
                <th class="pb-3 font-medium">
                  {{ $t('subscriptions.id') }}
                </th>
                <th class="pb-3 font-medium">
                  {{ $t('subscriptions.customerName') }}
                </th>
                <th class="pb-3 font-medium">
                  {{ $t('subscriptions.product') }}
                </th>
                <th class="pb-3 font-medium">
                  {{ $t('subscriptions.simulation.plan') }}
                </th>
                <th class="pb-3 font-medium">
                  {{ $t('subscriptions.simulation.price') }}
                </th>
                <th class="pb-3 font-medium">
                  {{ $t('pages.common.status') }}
                </th>
                <th class="pb-3 font-medium">
                  {{ $t('subscriptions.details.createTime') }}
                </th>
                <th class="pb-3 font-medium">
                  {{ $t('subscriptions.details.subExpirationDate') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr class="border-b border-[#f9fafb] last:border-b-0">
                <td class="py-4 font-mono text-xs">
                  {{ selectedSubscription.subscriptionId }}
                </td>
                <td class="py-4">
                  {{ selectedSubscription.customerInfoVo?.name || '-' }}
                </td>
                <td class="py-4">
                  {{ selectedSubscription.remoteProductVo?.name || '-' }}
                </td>
                <td class="py-4">
                  {{ getPlanLabel(selectedSubscription) }}
                </td>
                <td class="py-4">
                  {{ getPriceLabel(selectedSubscription) }}
                </td>
                <td class="py-4">
                  <component
                    :is="
                      renderDict(
                        selectedSubscription.status,
                        DictEnum.clink_subscription_status,
                      )
                    "
                  />
                </td>
                <td class="py-4">
                  <LocalTimeTooltip
                    :value="formatTime(selectedSubscription.createTime)"
                  />
                </td>
                <td class="py-4">
                  <LocalTimeTooltip
                    :value="
                      formatTime(
                        selectedSubscription.currentPeriodEnd ||
                          selectedSubscription.trialEnd,
                      )
                    "
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </Spin>

    <Modal
      v-model:open="createModalOpen"
      :confirm-loading="createLoading"
      :title="$t('subscriptions.simulation.newClock')"
      @ok="handleCreate"
    >
      <Form ref="createFormRef" :model="createForm" layout="vertical">
        <FormItem
          :label="$t('subscriptions.simulation.clockName')"
          name="name"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: $t('subscriptions.simulation.clockNamePlaceholder'),
            },
            {
              max: 64,
              message: $t('subscriptions.simulation.clockNameMax'),
            },
          ]"
        >
          <Input
            v-model:value="createForm.name"
            :maxlength="64"
            :placeholder="$t('subscriptions.simulation.clockNamePlaceholder')"
          />
        </FormItem>
        <FormItem
          :label="$t('subscriptions.simulation.bindSubscription')"
          name="subscriptionId"
          :rules="[
            {
              required: true,
              message: $t(
                'subscriptions.simulation.bindSubscriptionPlaceholder',
              ),
            },
          ]"
        >
          <Select
            v-model:value="createForm.subscriptionId"
            show-search
            :loading="subscriptionOptionsLoading"
            :placeholder="
              $t('subscriptions.simulation.bindSubscriptionPlaceholder')
            "
            :options="
              availableSubscriptions.map((item) => ({
                label: `${item.customerInfoVo?.name || '-'} - ${item.remoteProductVo?.name || '-'} (${item.subscriptionId})`,
                value: item.subscriptionId,
              }))
            "
            option-filter-prop="label"
          />
        </FormItem>
      </Form>
    </Modal>
  </div>
</template>

<style scoped>
.subscription-simulation :deep(.ant-spin-nested-loading),
.subscription-simulation :deep(.ant-spin-container) {
  height: 100%;
}
</style>
