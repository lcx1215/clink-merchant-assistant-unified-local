<script setup lang="tsx">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { CSSProperties } from 'vue';

import type { PaymentMethodConfig, PaymentMethodConfigResponse } from './api.d';

import { computed, h, onMounted, onUnmounted, ref, shallowRef } from 'vue';

import { DictEnum } from '@vben/constants';
import { cloneDeep, cn } from '@vben/utils';

import {
  CreditCardOutlined,
  MailOutlined,
  QuestionCircleOutlined,
  SaveOutlined,
} from '@ant-design/icons-vue';
import {
  Alert,
  Card,
  message,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
} from 'ant-design-vue';

import { TableSwitch } from '#/components/table';
import { $t } from '#/locales';
import { getDictOptions } from '#/utils/dict';
import { getPaymentType } from '#/utils/payment-type';

import { renderCountry } from '../channels/common';
import {
  merchantPaymentMethodList,
  recommendWithClink,
  updateMerchantPaymentMethodList,
} from './api';
import { paymentMethodEmitter } from './emitter';
import { useRetryState } from './retry';

const props = defineProps<{
  merchantId?: string;
}>();

const emit = defineEmits<{
  clinkCapabilityChange: [
    payload: {
      available: boolean;
      merchantChannelEditable?: boolean;
      reason?: string;
    },
  ];
}>();

function getIconElement(paymentMethod: string) {
  const size = 36;
  // card的图标
  if (paymentMethod === 'CARD') {
    return <CreditCardOutlined style={{ fontSize: `${size}px` }} />;
  }
  // 第三方支付图标
  const paymentType = getPaymentType(paymentMethod);
  if (paymentType) {
    return <img class={`size-[${size}px]`} src={paymentType.img} />;
  }
  return <QuestionCircleOutlined style={{ fontSize: `${size}px` }} />;
}

const paymentMethodOptions = getDictOptions(DictEnum.payment_method_type);

function isClinkPaymentMethodUnavailable(record: Partial<PaymentMethodConfig>) {
  // 没有商户渠道配置 ID 的记录来自 Clink 平台默认配置；无混合权限时只能展示为不可用。
  return data.value?.clinkChannelAvailable === false && !record.channelConfigId;
}

function clinkUnavailableReason() {
  return (
    data.value?.clinkUnavailableReason ||
    $t('merchant.smartPaymentRetry.tooltip')
  );
}

const columns = computed<ColumnsType<PaymentMethodConfig>>(() => [
  {
    dataIndex: 'paymentMethod',
    title: $t('merchant.paymentType.table.paymentMethod'),
    customCell(record, index) {
      if (typeof index !== 'number') {
        return {};
      }
      const { paymentMethodCode } = record;

      // Check previous row
      if (
        index > 0 &&
        dataSource.value[index - 1]?.paymentMethodCode === paymentMethodCode
      ) {
        return { rowSpan: 0 };
      }

      // Calculate rowSpan
      let rowSpan = 1;
      for (let i = index + 1; i < dataSource.value.length; i++) {
        if (dataSource.value[i]?.paymentMethodCode === paymentMethodCode) {
          rowSpan++;
        } else {
          break;
        }
      }
      // 组件库Bug 最后一行没有border-bottom
      const style: CSSProperties = {};
      if (index + rowSpan === dataSource.value.length) {
        style.borderBottom = '1px solid hsl(240deg 5.9% 90%) !important';
      }
      return { rowSpan, style };
    },
    customRender({ record }) {
      const { paymentMethodCode } = record;

      const label =
        paymentMethodOptions.find((item) => item.value === paymentMethodCode)
          ?.label ?? paymentMethodCode;
      const channelCount = dataSource.value.filter(
        (item) => item.paymentMethodCode === paymentMethodCode,
      ).length;

      return (
        <div class="flex items-center gap-3">
          {getIconElement(paymentMethodCode)}
          <div class="flex flex-col">
            <span class="font-bold">{label}</span>
            <span class="text-[13px] text-[#1a1a1a99]">
              {channelCount} {$t('merchant.paymentType.table.channels')}
            </span>
          </div>
        </div>
      );
    },
  },
  {
    dataIndex: ['configContent', 'channelCode'],
    title: $t('merchant.paymentType.table.channel'),
    customRender({ record }) {
      const channelCode = record.configContent?.channelCode;
      if (!isClinkPaymentMethodUnavailable(record)) {
        return channelCode;
      }
      return (
        <div class="flex items-center gap-2">
          <span>{channelCode}</span>
          <Tooltip title={clinkUnavailableReason()}>
            <Tag color="red">Unavailable</Tag>
          </Tooltip>
        </div>
      );
    },
  },
  {
    dataIndex: 'currencies',
    title: $t('merchant.paymentType.table.currencies'),
    customRender({ record }) {
      const { configContent } = record;
      return (
        <div class="flex flex-wrap gap-y-1">
          {(configContent.currencies ?? []).map((item) => (
            <Tag key={item}>{item}</Tag>
          ))}
        </div>
      );
    },
  },
  {
    dataIndex: 'region',
    title: $t('merchant.paymentType.table.countryRegion'),
    customRender({ record }) {
      const { configContent } = record;
      const regions = configContent.regions ?? [];
      return renderCountry(regions);
    },
  },
  {
    dataIndex: 'subscription',
    title: $t('merchant.paymentType.table.subscription'),
    customRender({ record }) {
      const {
        configContent: { subscriptionSupported },
      } = record;
      return (
        <Tag color={subscriptionSupported ? 'green' : 'red'}>
          {subscriptionSupported
            ? $t('merchant.paymentType.table.supported')
            : $t('merchant.paymentType.table.notSupported')}
        </Tag>
      );
    },
  },
  {
    dataIndex: 'status',
    title: $t('merchant.paymentType.table.status'),
    customRender({ record }) {
      if (isClinkPaymentMethodUnavailable(record)) {
        return (
          <Tooltip title={clinkUnavailableReason()}>
            <Tag color="red">Unavailable</Tag>
          </Tooltip>
        );
      }
      const { isEnabled } = record;
      return (
        <Tag color={isEnabled ? 'green' : 'red'}>
          {isEnabled ? $t('pages.common.enable') : $t('pages.common.disable')}
        </Tag>
      );
    },
  },
  {
    dataIndex: 'toggle',
    title: $t('merchant.paymentType.table.toggle'),
  },
]);

const data = ref<PaymentMethodConfigResponse>();
const dataSource = ref<PaymentMethodConfig[]>([]);
const lastDataSource = shallowRef<PaymentMethodConfig[]>([]);
const lastRecommendWithClink = ref(false);
// 重试  别的页面要用 共享
const { enableRetry, allowEditRetry } = useRetryState();

const loading = ref(false);
async function loadData() {
  loading.value = true;

  const resp = await merchantPaymentMethodList(props.merchantId);
  // 全部数据
  data.value = resp;
  // list
  // 按名称sort 不sort单元格合并会有问题
  dataSource.value = resp.paymentMethodConfigs.sort((a, b) => {
    const nameA = a.paymentMethodCode?.toLowerCase() || '';
    const nameB = b.paymentMethodCode?.toLowerCase() || '';
    return nameA.localeCompare(nameB);
  });
  // 上次数据 用于diff
  lastDataSource.value = cloneDeep(dataSource.value);
  lastRecommendWithClink.value = resp.recommendWithClink;
  // 重试
  enableRetry.value = resp.retryWithClink;
  // Billing 白名单商户可以独立编辑智能重试，优先使用后端新的 retry 权限字段。
  allowEditRetry.value = resp.retryWithClinkEditable ?? resp.allowEditClinkTag;
  emit('clinkCapabilityChange', {
    available: resp.clinkChannelAvailable ?? true,
    merchantChannelEditable: resp.merchantChannelEditable ?? false,
    reason: resp.clinkUnavailableReason,
  });

  loading.value = false;
}
onMounted(loadData);

const showAction = computed(() => {
  // 推荐 不显示
  if (recommendWithClinkComp.value) {
    return false;
  }
  console.log(
    JSON.stringify(lastDataSource.value.map((item) => item.isEnabled)),
  );
  console.log(JSON.stringify(dataSource.value.map((item) => item.isEnabled)));
  // 不一致才显示操作列
  if (
    JSON.stringify(lastDataSource.value) !== JSON.stringify(dataSource.value)
  ) {
    return true;
  }
  if (data.value?.recommendWithClink !== lastRecommendWithClink.value) {
    return true;
  }
  return false;
});

const recommendWithClinkComp = computed(() => data.value?.recommendWithClink);
// 更新 Clink Recommended
async function updateRecommendWithClink(checked: any) {
  if (!data.value) {
    return;
  }
  // 切换到不推荐 不需要调用接口
  if (!checked) {
    message.warning({
      content: $t('merchant.paymentType.customModeTip'),
      duration: 3,
    });
    // 设置状态
    data.value.recommendWithClink = false;
    return;
  }
  loading.value = true;
  // 刷新状态 true
  await recommendWithClink(props.merchantId);
  message.success($t('merchant.paymentType.clinkRecommendedSuccess'));
  // 刷新数据
  await loadData();

  loading.value = false;
}

async function handleSave() {
  await saveLogic();
  message.success($t('merchant.paymentType.saveSuccess'));
  // Modal.confirm({
  //   title: $t('merchant.paymentType.confirmTitle'),
  //   content: $t('merchant.paymentType.confirmContent'),
  //   onOk: saveLogic,
  // });
}

async function handleCancel() {
  loading.value = true;

  if (lastRecommendWithClink.value) {
    await recommendWithClink(props.merchantId);
  }
  await loadData();
  message.warning($t('merchant.paymentType.cancelRestore'));

  loading.value = false;
}

async function saveLogic() {
  try {
    loading.value = true;

    const list = dataSource.value.map((item) => ({
      paymentMethodConfigId: item.paymentMethodConfigId,
      isEnabled: item.isEnabled,
    }));
    await updateMerchantPaymentMethodList(
      { paymentMethodConfigList: list },
      props.merchantId,
    );
    await loadData();
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  paymentMethodEmitter.on('reload', loadData);
});
onUnmounted(() => {
  paymentMethodEmitter.off('reload', loadData);
});
</script>

<template>
  <div :class="cn('flex flex-col gap-4')">
    <div class="text-xl font-bold">{{ $t('merchant.paymentType.title') }}</div>
    <Card :bordered="false" size="small">
      <div :class="cn('p-2')">
        <div :class="cn('mb-5 flex items-start justify-between')">
          <div :class="cn('flex flex-col gap-1')">
            <div class="text-base font-semibold">
              {{ $t('merchant.paymentType.existingPaymentMethods') }}
            </div>
            <div class="text-sm text-gray-500">
              {{ $t('merchant.paymentType.clinkRecommendedDesc') }}
            </div>
          </div>

          <div :class="cn('flex items-center gap-3')">
            <span class="text-sm font-medium">
              {{ $t('merchant.paymentType.clinkRecommended') }}
            </span>
            <Tooltip
              :title="$t('merchant.paymentType.onlyMorTip')"
              :overlay-class-name="allowEditRetry ? 'hidden' : ''"
            >
              <TableSwitch
                :disabled="loading || !allowEditRetry"
                :confirm="!recommendWithClinkComp"
                :api="updateRecommendWithClink"
                :checked-value="true"
                :un-checked-value="false"
                checked-text=""
                un-checked-text="''"
                :value="data?.recommendWithClink"
              />
            </Tooltip>
          </div>
        </div>

        <div v-if="showAction && dataSource.length > 0" class="mb-4">
          <Alert
            type="warning"
            :message="$t('merchant.paymentType.customModeWarning')"
            show-icon
          >
            <template #action>
              <a-button
                :disabled="loading"
                size="small"
                type="text"
                @click="handleCancel"
              >
                {{ $t('merchant.paymentType.revertChanges') }}
              </a-button>
            </template>
          </Alert>
        </div>

        <Table
          class="mt-4"
          :columns="columns"
          :data-source="dataSource"
          :pagination="false"
          :loading="loading"
          :row-class-name="
            (record) =>
              isClinkPaymentMethodUnavailable(record)
                ? 'clink-unavailable-row'
                : ''
          "
          row-key="paymentMethodConfigId"
        >
          <template #bodyCell="{ column, record }">
            <!-- 货币 -->
            <template v-if="column.dataIndex === 'currency'">
              <Tag v-for="item in record.currency" :key="item">{{ item }}</Tag>
            </template>
            <!-- 切换 -->
            <template v-if="column.dataIndex === 'toggle'">
              <Tooltip
                :title="
                  isClinkPaymentMethodUnavailable(record)
                    ? clinkUnavailableReason()
                    : $t('merchant.paymentType.disableTip')
                "
                :overlay-class-name="
                  !recommendWithClinkComp &&
                  !isClinkPaymentMethodUnavailable(record)
                    ? 'hidden'
                    : ''
                "
              >
                <Switch
                  v-model:checked="record.isEnabled"
                  :disabled="
                    recommendWithClinkComp ||
                    isClinkPaymentMethodUnavailable(record)
                  "
                />
              </Tooltip>
            </template>
          </template>
        </Table>

        <!-- 不推荐才可以保存 -->
        <div v-if="showAction" class="mt-6 flex items-center justify-end">
          <Space>
            <a-button :disabled="loading" @click="handleCancel">
              {{ $t('merchant.paymentType.cancel') }}
            </a-button>
            <a-button
              class="shadow-md"
              :icon="h(SaveOutlined)"
              :disabled="loading"
              type="primary"
              @click="handleSave"
            >
              {{ $t('settings.merchant.setting.accountDetails.save') }}
            </a-button>
          </Space>
        </div>

        <div
          :class="
            cn(
              'mt-6',
              'flex items-center justify-between rounded-lg',
              'border px-4 py-3',
            )
          "
        >
          <div class="flex items-center gap-2">
            <MailOutlined :style="{ fontSize: '20px' }" />
            <span class="text-sm font-medium">
              {{ $t('merchant.paymentType.needMore') }}
            </span>
          </div>
          <a-button
            href="https://www.clinkbill.com/contact"
            target="_blank"
            type="primary"
            ghost
            class="bg-white"
          >
            {{ $t('merchant.paymentType.contactUs') }}
          </a-button>
        </div>
      </div>
    </Card>
  </div>
</template>

<style scoped lang="scss">
:deep(.clink-unavailable-row) {
  color: #9ca3af;
  background: #fafafa;
}

:deep(.clink-unavailable-row td) {
  background: #fafafa !important;
}

:deep(.clink-unavailable-row .ant-tag) {
  opacity: 0.85;
}
</style>
