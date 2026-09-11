<!-- eslint-disable prettier/prettier -->
<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';

import type { ChannelConfigForm as ChannelConfigFormBase } from '#/views/settings/merchant/setting/components/chanel-config';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cloneDeep, cn } from '@vben/utils';

import {
  Form,
  FormItem,
  Input,
  RadioGroup,
  Select,
  Switch,
} from 'ant-design-vue';
import { difference, pick, uniq } from 'lodash-es';

import {
  autoGenerateWebhookEndpoint,
  chanelConfigAdd,
  chanelConfigInfo,
  chanelConfigUpdate,
  getChannelFormFieldByCodePlatform,
} from '#/api/settings/chanel-config-platform';
import { getDictOptions } from '#/utils/dict';
import { useCopy } from '#/utils/hooks';
import { useBeforeCloseDiff } from '#/utils/popup';
import {
  formRules,
  getMerchantLabelByChannelCode,
} from '#/views/settings/merchant/setting/components/chanel-config';
import { useChannelGuideModal } from '#/views/settings/merchant/setting/components/channel-guide-modal';
import PropertiesEditTable from '#/views/settings/merchant/setting/components/channels/properties-edit-table.vue';

import { routePropertiesListForPlatform } from './api';

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

type ChannelConfigForm = Omit<ChannelConfigFormBase, 'retryWithClink'>;

/**
 * 定义默认值 用于reset
 */
const defaultValues: Partial<ChannelConfigForm> = {
  channelConfigId: undefined,
  channelCode: undefined,
  channelApiKey: undefined,
  channelMerchantId: undefined,
  webhookSignatureKey: undefined,
  generateWebhookUrl: undefined,
  channelAlias: undefined,
  publishableKey: undefined,
  supportsConnectAccount: false,
  channelEndpointUrl: undefined,
  status: undefined,
  // 新加的
  liveUrlPrefix: undefined,
  clientId: undefined,
};

// 创建态的 switch 会直接写入 formData，默认值必须隔离实例避免污染下一次打开。
function createDefaultValues() {
  return { ...defaultValues };
}

/**
 * 表单数据ref
 */
const formData = ref(createDefaultValues());

function customFormValueGetter() {
  return JSON.stringify(formData.value);
}

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: customFormValueGetter,
    currentGetter: customFormValueGetter,
  },
);
// 要显示在表单的字段
const showFieldList = ref<string[]>([]);
function isShowField(field: string) {
  return showFieldList.value.includes(field);
}

let channelCodeController = new AbortController();
async function handleSelect(anyCode: any) {
  const code = anyCode as string;
  try {
    modalApi.modalLoading(true);
    // 取消上一次请求
    channelCodeController.abort();
    generateWebhookController.abort();
    // 新建请求signal
    channelCodeController = new AbortController();
    // 发起请求
    const resp = await getChannelFormFieldByCodePlatform(code, {
      signal: channelCodeController.signal,
    });
    // 设置要显示的字段
    showFieldList.value =
      code === 'airwallex'
        ? uniq([
            ...(resp.allowedFields ?? []),
            'channelAlias',
            'generateWebhookUrl',
          ])
        : uniq(resp.allowedFields ?? []);
    clearGeneratedWebhookFields();
    if (code === 'airwallex' && formData.value.channelMerchantId) {
      await maybeGenerateWebhookUrl();
    }
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.modalLoading(false);
  }
}

let generateWebhookController = new AbortController();
function isCanceledError(error: unknown) {
  const err = error as { code?: string; name?: string };
  return (
    err?.name === 'AbortError' ||
    err?.name === 'CanceledError' ||
    err?.code === 'ERR_CANCELED'
  );
}

function clearGeneratedWebhookFields() {
  formData.value.channelAlias = undefined;
  formData.value.generateWebhookUrl = undefined;
}

function removeGeneratedWebhookFields(data: Partial<ChannelConfigForm>) {
  Reflect.deleteProperty(data, 'generateWebhookUrl');
}

function isCurrentWebhookRequest(requestSnapshot: {
  channelAlias?: string;
  channelCode?: string;
  channelMerchantId?: string;
}) {
  return (
    formData.value.channelAlias === requestSnapshot.channelAlias &&
    formData.value.channelCode === requestSnapshot.channelCode &&
    formData.value.channelMerchantId === requestSnapshot.channelMerchantId
  );
}

async function maybeGenerateWebhookUrl() {
  if (isUpdate.value) {
    return;
  }
  if (formData.value.channelCode !== 'airwallex') {
    formData.value.generateWebhookUrl = undefined;
    return;
  }
  if (!formData.value.channelMerchantId || !formData.value.channelAlias) {
    formData.value.generateWebhookUrl = undefined;
    return;
  }

  const requestSnapshot = {
    channelAlias: formData.value.channelAlias,
    channelCode: formData.value.channelCode,
    channelMerchantId: formData.value.channelMerchantId,
  };
  generateWebhookController.abort();
  generateWebhookController = new AbortController();
  try {
    const resp = await autoGenerateWebhookEndpoint(
      {
        channelAlias: requestSnapshot.channelAlias,
        channelCode: requestSnapshot.channelCode,
        channelMerchantId: requestSnapshot.channelMerchantId,
      },
      {
        signal: generateWebhookController.signal,
      },
    );
    if (!isCurrentWebhookRequest(requestSnapshot)) {
      return;
    }
    formData.value.channelAlias = resp.channelAlias;
    formData.value.generateWebhookUrl = resp.generateWebhookUrl;
  } catch (error) {
    if (!isCanceledError(error)) {
      throw error;
    }
  }
}

const [BasicModal, modalApi] = useVbenModal({
  class: 'w-[550px]',
  fullscreenButton: false,
  destroyOnClose: true,
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { id } = modalApi.getData() as { id?: string };
    isUpdate.value = !!id;

    if (isUpdate.value && id) {
      const [record, list] = await Promise.all([
        chanelConfigInfo(id),
        routePropertiesListForPlatform(),
      ]);
      // 只赋值存在的字段
      const filterRecord = pick(record, Object.keys(defaultValues));
      formData.value = {
        ...createDefaultValues(),
        ...filterRecord,
        supportsConnectAccount: filterRecord.supportsConnectAccount ?? false,
      };

      const fieldResp = await getChannelFormFieldByCodePlatform(
        record.channelCode,
      );
      showFieldList.value = getUpdateShowFields(
        filterRecord,
        fieldResp.allowedFields ?? [],
      );

      // 表格相关
      if (list) {
        // console.log(list);
        const filterList = list
          .filter((item) => item.channelConfigId === record.channelConfigId)
          .map((item) =>
            normalizeSupportsPasswordlessPayment(item as Record<string, any>),
          );
        // 加载表格数据
        editTableRef.value?.tableApiGetter().grid.loadData(filterList);
        // 设置scopeMap
        editTableRef.value?.setScopeMap(record.paymentMethodScopeMap);
      }
    } else {
      // 新增 设置默认值
      formData.value.status = 'Active';
    }
    await markInitialized();

    modalApi.modalLoading(false);
  },
});

const formRef = ref<FormInstance | null>(null);
const allFields = [
  'channelApiKey',
  'channelMerchantId',
  'webhookSignatureKey',
  'liveUrlPrefix',
  'clientId',
  'supportsConnectAccount',
];

/**
 * 编辑态保持旧逻辑：只展示已有值的渠道特殊字段；connect 标识由 allowedFields 单独控制。
 */
const updateSpecialFields = ['liveUrlPrefix', 'clientId'];

function getUpdateShowFields(
  record: Partial<ChannelConfigForm>,
  allowedFields: string[],
) {
  const fields = updateSpecialFields.filter(
    (field) => record[field as keyof ChannelConfigForm],
  );
  if (allowedFields.includes('supportsConnectAccount')) {
    fields.push('supportsConnectAccount');
  }
  return uniq(fields);
}

function normalizeExtValue(ext: unknown) {
  if (ext && typeof ext === 'object' && !Array.isArray(ext)) {
    const keys = Object.keys(ext as Record<string, unknown>);
    return keys.length > 0 ? JSON.stringify(ext) : null;
  }
  return ext ?? null;
}

function normalizeSupportsPasswordlessPayment(record: Record<string, any>) {
  const isCard = record?.paymentMethod === 'CARD';

  return {
    ...record,
    ext: normalizeExtValue(record?.ext),
    supportsPasswordlessPayment:
      isCard || record?.supportsPasswordlessPayment === true,
  };
}

async function handleConfirm() {
  try {
    modalApi.lock(true);
    await maybeGenerateWebhookUrl();
    await formRef.value?.validate();
    // 可能会做数据处理 使用cloneDeep深拷贝
    const data = cloneDeep(formData.value);
    if (data.channelCode !== 'airwallex') {
      removeGeneratedWebhookFields(data);
    }
    // 只有新增需要去掉
    if (!isUpdate.value) {
      // 去除不需要的字段 取差集
      const resp = await getChannelFormFieldByCodePlatform(data.channelCode!);
      const removeFields = difference(allFields, resp.allowedFields ?? []);
      removeFields.forEach((key) => {
        Reflect.deleteProperty(data, key);
      });
    }
    if (isUpdate.value) {
      // 不通过才会有值 {[fieldName]: data}
      const notValid = await editTableRef.value
        ?.tableApiGetter()
        .grid.validate();
      if (notValid) {
        const index0 = Object.values(notValid)[0];
        // 滚动到第一个错误的位置
        if (index0) {
          ((index0[0] as any)?.cell as HTMLElement).scrollIntoView({
            block: 'center',
            inline: 'center',
          });
        }
        return;
      }

      // 校验通过 才能获取数据
      const tableList = editTableRef.value
        ?.tableApiGetter()
        .grid.getTableData().fullData;
      // 加上channelConfigId
      const requestList = (tableList ?? []).map((item) => {
        const normalized = normalizeSupportsPasswordlessPayment(
          item as Record<string, any>,
        );

        return {
          ...normalized,
          channelConfigId: data.channelConfigId,
          channelCode: data.channelCode,
        };
      });
      console.log(requestList);
      const requestData: {
        channelConfigId: ChannelConfigForm['channelConfigId'];
        remoteRoutingProperties: any[];
        status: string | undefined;
        supportsConnectAccount?: boolean;
      } = {
        channelConfigId: data.channelConfigId,
        status: data.status,
        remoteRoutingProperties: requestList,
      };
      if (isShowField('supportsConnectAccount')) {
        requestData.supportsConnectAccount = data.supportsConnectAccount;
      }
      // return;
      await chanelConfigUpdate(requestData);
    } else {
      await chanelConfigAdd(data);
    }
    resetInitialized();
    emit('reload');
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

async function handleClosed() {
  generateWebhookController.abort();
  formData.value = createDefaultValues();
  formRef.value?.resetFields();
  resetInitialized();
}

const { copyText } = useCopy();

const statusOptions = getDictOptions('channel_config_status');
// 这个配置不一样
const channelOptions = getDictOptions('channel_code_type');

const [ModalCollection, channelGuideModalApi] = useChannelGuideModal();
// 需要显示渠道引导的列表
const showLinkGuideChannelList = ['adyen', 'airwallex', 'checkout'];
function linkClick(channelCode: string, field: keyof ChannelConfigForm) {
  switch (channelCode) {
    case 'adyen': {
      const {
        adyenMerchantAccountModalApi,
        aydenApiKeyModalApi,
        adyenUrlPrefixModalApi,
      } = channelGuideModalApi;

      if (field === 'channelApiKey') {
        aydenApiKeyModalApi.open();
      }
      if (field === 'channelMerchantId') {
        adyenMerchantAccountModalApi.open();
      }
      if (field === 'liveUrlPrefix') {
        adyenUrlPrefixModalApi.open();
      }
      break;
    }

    case 'airwallex': {
      const { airwallexApiKeyModalApi, airwallexClientIdModalApi } =
        channelGuideModalApi;

      if (field === 'channelApiKey') {
        airwallexApiKeyModalApi.open();
      }
      // clientID
      if (field === 'channelMerchantId') {
        airwallexClientIdModalApi.open();
      }
      break;
    }

    case 'checkout': {
      const {
        checkoutApiKeyModalApi,
        checkoutChannelIdModalApi,
        checkoutClientIdModalApi,
      } = channelGuideModalApi;

      if (field === 'channelApiKey') {
        checkoutApiKeyModalApi.open();
      }
      // channelId
      if (field === 'channelMerchantId') {
        checkoutChannelIdModalApi.open();
      }
      // clientID
      if (field === 'clientId') {
        checkoutClientIdModalApi.open();
      }
      break;
    }
  }
}

const editTableRef = ref<InstanceType<typeof PropertiesEditTable>>();
</script>

<template>
  <BasicModal
    :title="title"
    :class="
      cn({
        'w-[1000px]': isUpdate,
      })
    "
  >
    <Form layout="vertical" :model="formData" ref="formRef">
      <div
        :class="
          cn('grid gap-x-4 gap-y-0', {
            'grid-cols-1': !isUpdate,
            'grid-cols-2': isUpdate,
          })
        "
      >
        <FormItem no-style name="channelConfigId">
          <Input hidden v-model:value="formData.channelConfigId" />
        </FormItem>

        <FormItem
          :label="$t('settings.merchant.setting.linked.connectTo')"
          name="channelCode"
          :rules="formRules.channelCode"
        >
          <Select
            v-model:value="formData.channelCode"
            :placeholder="$t('ui.formRules.selectRequired')"
            :options="channelOptions"
            :disabled="isUpdate"
            @select="handleSelect"
          />
        </FormItem>

        <FormItem
          v-if="formData?.channelCode && !isUpdate"
          :label="$t('settings.merchant.setting.linked.credentials')"
        >
          <span class="text-sm text-[#8A8F9E]">
            {{
              $t('settings.merchant.setting.linked.credentialsRequired', [
                formData.channelCode,
              ])
            }}
          </span>
        </FormItem>

        <FormItem
          v-if="isShowField('channelApiKey') || isUpdate"
          name="channelApiKey"
          :rules="formRules.channelApiKey"
        >
          <template #label>
            <span>{{ $t('settings.merchant.setting.linked.apiKey') }}</span>

            <a-button
              v-if="
                showLinkGuideChannelList.includes(formData.channelCode ?? '')
              "
              :style="{ float: 'right' }"
              type="link"
              size="small"
              @click="linkClick(formData.channelCode!, 'channelApiKey')"
            >
              {{
                $t('guide.howTo', {
                  channel: formData.channelCode,
                  action: $t('settings.merchant.setting.linked.apiKey'),
                })
              }}
            </a-button>
          </template>
          <Input
            v-model:value="formData.channelApiKey"
            :placeholder="$t('ui.formRules.required')"
            :disabled="isUpdate"
          />
        </FormItem>

        <!-- 不同的渠道有不同的label显示 -->
        <FormItem
          v-if="
            (isShowField('channelMerchantId') && formData.channelCode) ||
            isUpdate
          "
          name="channelMerchantId"
          :rules="formRules.channelMerchantId"
        >
          <template #label>
            <span>{{
              getMerchantLabelByChannelCode(formData.channelCode)
            }}</span>

            <a-button
              v-if="
                showLinkGuideChannelList.includes(formData.channelCode ?? '')
              "
              :style="{ float: 'right' }"
              type="link"
              size="small"
              @click="linkClick(formData.channelCode!, 'channelMerchantId')"
            >
              {{
                $t('guide.howTo', {
                  channel: formData.channelCode,
                  action: getMerchantLabelByChannelCode(formData.channelCode),
                })
              }}
            </a-button>
          </template>
          <Input
            v-model:value="formData.channelMerchantId"
            :disabled="isUpdate"
            :placeholder="$t('ui.formRules.required')"
            @blur="maybeGenerateWebhookUrl"
          />
        </FormItem>

        <FormItem
          v-if="isShowField('channelEndpointUrl') || isUpdate"
          :label="$t('settings.merchant.setting.linked.channelEndpointUrl')"
          name="channelEndpointUrl"
          :rules="formRules.channelEndpointUrl"
        >
          <Input
            v-model:value="formData.channelEndpointUrl"
            :disabled="true"
            :placeholder="$t('ui.formRules.required')"
          />
        </FormItem>

        <FormItem
          v-if="isShowField('channelAlias') || isUpdate"
          :label="$t('settings.merchant.setting.linked.channelAlias')"
          name="channelAlias"
          :rules="formRules.channelAlias"
        >
          <Input
            v-model:value="formData.channelAlias"
            :disabled="isUpdate"
            :placeholder="$t('ui.formRules.required')"
            @blur="maybeGenerateWebhookUrl"
          />
        </FormItem>

        <FormItem
          v-if="isShowField('generateWebhookUrl') || isUpdate"
          :label="$t('settings.merchant.setting.linked.clinkGenerated')"
          name="generateWebhookUrl"
          :rules="formRules.generateWebhookUrl"
        >
          <Input
            v-model:value="formData.generateWebhookUrl"
            :disabled="true"
            :placeholder="
              $t('settings.merchant.setting.linked.clinkGeneratedPlaceholder')
            "
          >
            <template #addonAfter>
              <div
                class="cursor-pointer"
                @click="copyText(formData.generateWebhookUrl ?? '')"
              >
                {{ $t('pages.common.copy') }}
              </div>
            </template>
          </Input>
        </FormItem>

        <FormItem
          v-if="isShowField('webhookSignatureKey') || isUpdate"
          :label="$t('settings.merchant.setting.linked.webhookSignatureKey')"
          name="webhookSignatureKey"
          :rules="formRules.webhookSignatureKey"
        >
          <Input
            v-model:value="formData.webhookSignatureKey"
            :disabled="isUpdate"
            :placeholder="$t('ui.formRules.required')"
          />
        </FormItem>

        <FormItem
          v-if="isShowField('publishableKey')"
          :label="$t('settings.merchant.setting.linked.publishableKey')"
          name="publishableKey"
          :rules="formRules.publishableKey"
        >
          <Input
            v-model:value="formData.publishableKey"
            :disabled="isUpdate"
            :placeholder="$t('ui.formRules.required')"
          />
        </FormItem>

        <FormItem
          v-if="isShowField('supportsConnectAccount')"
          :label="$t('settings.merchant.setting.linked.supportsConnectAccount')"
          name="supportsConnectAccount"
        >
          <Switch v-model:checked="formData.supportsConnectAccount" />
        </FormItem>

        <FormItem
          v-if="isShowField('liveUrlPrefix')"
          name="liveUrlPrefix"
          :rules="formRules.liveUrlPrefix"
        >
          <template #label>
            <span>{{
              $t('settings.merchant.setting.linked.liveUrlPrefix')
            }}</span>

            <a-button
              v-if="
                showLinkGuideChannelList.includes(formData.channelCode ?? '')
              "
              :style="{ float: 'right' }"
              type="link"
              size="small"
              @click="linkClick(formData.channelCode!, 'liveUrlPrefix')"
            >
              {{
                $t('guide.howTo', {
                  channel: formData.channelCode,
                  action: $t('settings.merchant.setting.linked.liveUrlPrefix'),
                })
              }}
            </a-button>
          </template>
          <Input
            v-model:value="formData.liveUrlPrefix"
            :disabled="isUpdate"
            :placeholder="$t('ui.formRules.required')"
          />
        </FormItem>

        <FormItem
          v-if="isShowField('clientId')"
          name="clientId"
          :rules="formRules.clientId"
        >
          <template #label>
            <span>{{ $t('settings.merchant.setting.linked.clientId') }}</span>

            <a-button
              v-if="
                showLinkGuideChannelList.includes(formData.channelCode ?? '')
              "
              :style="{ float: 'right' }"
              type="link"
              size="small"
              @click="linkClick(formData.channelCode!, 'clientId')"
            >
              {{
                $t('guide.howTo', {
                  channel: formData.channelCode,
                  action: $t('settings.merchant.setting.linked.clientId'),
                })
              }}
            </a-button>
          </template>
          <Input
            v-model:value="formData.clientId"
            :disabled="isUpdate"
            :placeholder="$t('ui.formRules.required')"
          />
        </FormItem>
      </div>

      <FormItem
        v-if="isUpdate"
        :label="$t('pages.common.status')"
        name="status"
        :rules="formRules.status"
      >
        <RadioGroup
          v-model:value="formData.status"
          button-style="solid"
          option-type="button"
          :options="statusOptions"
        />
      </FormItem>
    </Form>

    <!-- 编辑路由属性 -->
    <PropertiesEditTable
      v-if="isUpdate"
      ref="editTableRef"
      :channel-code="formData.channelCode!"
    />

    <ModalCollection />
  </BasicModal>
</template>

<style lang="scss" scoped>
:deep(div.ant-col.ant-form-item-label > label) {
  display: block;
}
</style>
