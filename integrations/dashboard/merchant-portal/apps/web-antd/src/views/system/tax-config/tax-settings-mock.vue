<script setup lang="ts">
import type { FormInstance, SelectProps } from 'ant-design-vue';
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config-platform';
import type {
  TaxChannelConfigInsertBo,
  TaxChannelConfigUpdateBo,
  TaxChannelConfigVo,
  TaxConfigApiScope,
  TaxConfigMeta,
  TaxConfigOption,
  TaxConfigStatus,
  TaxRuleConfigInsertBo,
  TaxRuleConfigUpdateBo,
  TaxRuleConfigVo,
} from '#/api/system/tax-config/model';

import { computed, onMounted, ref, watch } from 'vue';

import { DictEnum } from '@vben/constants';

import {
  Button,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  TabPane,
  Tabs,
  Tag,
} from 'ant-design-vue';

import { chanelConfigListForPlatform } from '#/api/settings/chanel-config-platform';
import {
  taxChannelConfigAdd,
  taxChannelConfigChangeStatus,
  taxChannelConfigDelete,
  taxChannelConfigList,
  taxChannelConfigUpdate,
  taxConfigMeta,
  taxConfigMorMerchantOptions,
  taxRuleConfigAdd,
  taxRuleConfigChangeEnabled,
  taxRuleConfigDelete,
  taxRuleConfigInfo,
  taxRuleConfigList,
  taxRuleConfigUpdate,
} from '#/api/system/tax-config';
import { LocalTimeTooltip } from '#/components/common';
import { countryOptionsWithFlag, getCountry } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';

interface CreateFormModel {
  country: string[];
  enabled: boolean;
  excludedMerchantIds: string[];
  merchantIds: string[];
  paymentChannelCodes: string[];
  paymentMethod: string[];
  priority: number;
  ruleType: string;
  taxChannelConfigId: string;
  taxName: string;
  taxRate: number | undefined;
}

interface ChannelFormModel {
  alias: string;
  apiKey: string;
  status: string;
  taxChannel: string;
}

const props = defineProps<{
  apiScope?: TaxConfigApiScope;
  merchantId?: string;
}>();

const ALL_MERCHANTS_VALUE = 'ALL';
const ALL_COUNTRIES_VALUE = 'ALL';
const ALL_PAYMENT_METHODS_VALUE = 'ALL';
const ALL_PAYMENT_CHANNELS_VALUE = 'ALL';
const PLATFORM_MERCHANT_VALUE = 'mcht_ea62kceciexo';
const RULE_TYPE_PAYMENT_METHOD_RATE = 'PAYMENT_METHOD_RATE';

const apiScope = computed<TaxConfigApiScope>(() => {
  return props.apiScope ?? (props.merchantId ? 'system' : 'platform');
});

const apiScopeParam = computed(() => ({
  apiScope: apiScope.value,
}));

const showRuleConfig = computed(() => {
  return apiScope.value === 'platform' && !props.merchantId;
});

const merchantRuleTypeFallbackOptions: TaxConfigOption<string>[] = [
  { label: '商户自持', value: 'MERCHANT_HOSTED' },
  { label: '支付方式税率', value: 'PAYMENT_METHOD_RATE' },
  { label: '商户白名单', value: 'MERCHANT_WHITELIST' },
  { label: '商户税率规则', value: 'MERCHANT_RATE_RULE' },
  { label: '支付网关代扣', value: 'PAYMENT_GATEWAY_WITHHOLDING' },
];

const defaultMeta: TaxConfigMeta = {
  attributionTypeOptions: [
    { label: '平台级', value: 0 },
    { label: '商户级', value: 1 },
  ],
  ruleTypeOptions: [
    { label: '平台白名单', value: 'PLATFORM_WHITELIST' },
    { label: '默认报税', value: 'DEFAULT_FILING' },
    { label: '平台MOR', value: 'PLATFORM_MOR' },
    { label: '商户自持', value: 'MERCHANT_HOSTED' },
    { label: '支付方式税率', value: 'PAYMENT_METHOD_RATE' },
    { label: '商户白名单', value: 'MERCHANT_WHITELIST' },
    { label: '商户税率规则', value: 'MERCHANT_RATE_RULE' },
    { label: '支付网关代扣', value: 'PAYMENT_GATEWAY_WITHHOLDING' },
  ],
  filingTypeOptions: [
    { label: '白名单不报税', value: 'WHITELIST_EXEMPT' },
    { label: '支付方式已配置', value: 'PAYMENT_METHOD_CONFIGURED' },
    { label: '商户已配置', value: 'MERCHANT_CONFIGURED' },
    { label: '平台MOR报税', value: 'PLATFORM_MOR' },
    { label: '商户自持报税', value: 'MERCHANT_HOSTED' },
    { label: '支付网关代扣', value: 'PAYMENT_GATEWAY_WITHHOLDING' },
  ],
  taxChannelOptions: [
    { label: 'Anrok', value: 'anrok' },
    { label: 'Local', value: 'local' },
    { label: 'Whitelist', value: 'whitelist' },
    { label: 'Gateway Withholding', value: 'gateway_withholding' },
  ],
  statusOptions: [
    { label: '启用', value: 'ENABLED' },
    { label: '停用', value: 'DISABLED' },
    { label: '草稿', value: 'DRAFT' },
  ],
};

const meta = ref<TaxConfigMeta>(defaultMeta);

const activeConfigTab = ref('channel');

const channelLoading = ref(false);
const selectedChannel = ref('all');
const selectedChannelStatus = ref('all');
const channelKeyword = ref('');
const channelRows = ref<TaxChannelConfigVo[]>([]);
const paymentChannelRows = ref<MerchantChannelCoinfig[]>([]);

const channelModalOpen = ref(false);
const channelSubmitting = ref(false);
const channelFormRef = ref<FormInstance>();
const channelIsUpdate = ref(false);
const editingChannelConfigId = ref('');
const channelChangingStatusId = ref('');
const channelDeletingId = ref('');

const ruleLoading = ref(false);
const selectedRuleType = ref('all');
const selectedRuleChannelConfigId = ref('all');
const ruleInited = ref(false);

const createModalOpen = ref(false);
const creating = ref(false);
const changingEnabledId = ref('');
const deletingId = ref('');
const createFormRef = ref<FormInstance>();
const isUpdate = ref(false);
const editingRuleConfigId = ref('');
const editingOriginalTaxChannelConfigId = ref('');
const rulePriorityUpperBound = ref(1);
const rulePriorityOptions = computed(() => {
  const upperBound = Math.max(1, Number(rulePriorityUpperBound.value) || 1);
  return Array.from({ length: upperBound }, (_, index) => {
    const priority = index + 1;
    return {
      label: String(priority),
      value: priority,
    };
  });
});

const detailModalOpen = ref(false);
const detailLoading = ref(false);
const detailRecord = ref<null | TaxRuleConfigVo>(null);

const rows = ref<TaxRuleConfigVo[]>([]);
const merchantOptions = ref<TaxConfigOption<string>[]>([]);
const merchantSelectOptions = computed<TaxConfigOption<string>[]>(() => [
  { label: 'ALL', value: ALL_MERCHANTS_VALUE },
  ...merchantOptions.value,
]);

function getFirstValue(
  options: TaxConfigOption[] | undefined,
  fallback: string,
) {
  const value = options?.[0]?.value;
  return value === undefined ? fallback : String(value);
}

function requiresTaxRate(model: Pick<CreateFormModel, 'ruleType'>) {
  return model.ruleType === RULE_TYPE_PAYMENT_METHOD_RATE;
}

function getEnabledTaxChannelConfigs() {
  return channelRows.value.filter((item) => {
    return item.taxChannelConfigId && item.status === 'ENABLED';
  });
}

function getTaxChannelConfigLabel(value?: null | string) {
  if (!value) {
    return '-';
  }

  const record = channelRows.value.find((item) => {
    return item.taxChannelConfigId === value;
  });

  if (!record) {
    return '-';
  }

  return (
    record.alias?.trim() ||
    getOptionLabel(taxChannelOptions.value, record.taxChannel)
  );
}

function getMerchantLabel(value?: null | string) {
  if (value === ALL_MERCHANTS_VALUE) {
    return 'ALL';
  }
  if (!value) {
    return '-';
  }
  return (
    merchantOptions.value.find((item) => item.value === value)?.label ?? '-'
  );
}

function getRuleExtMerchantIds(
  record: null | Partial<TaxRuleConfigVo> | undefined,
  fieldName: 'excludedMerchantIds' | 'targetMerchantIds',
): string[] {
  return getRuleExtStringList(record, fieldName);
}

function getRuleExtStringList(
  record: null | Partial<TaxRuleConfigVo> | undefined,
  fieldName: string,
): string[] {
  if (!record) {
    return [];
  }
  try {
    const ext = record.ext ? JSON.parse(record.ext) : {};
    if (Array.isArray(ext[fieldName])) {
      return ext[fieldName].filter((item: unknown): item is string => {
        return typeof item === 'string' && item.length > 0;
      });
    }
  } catch {
    // ignore invalid ext and fallback outside
  }
  return [];
}

function getRuleMerchantIds(
  record?: null | Partial<TaxRuleConfigVo>,
): string[] {
  const merchantIds = getRuleExtMerchantIds(record, 'targetMerchantIds').filter(
    (item) => item !== PLATFORM_MERCHANT_VALUE,
  );
  if (merchantIds.length > 0) {
    return merchantIds;
  }
  if (record?.attributionType === 0) {
    return [];
  }
  return record?.merchantId && record.merchantId !== PLATFORM_MERCHANT_VALUE
    ? [record.merchantId]
    : [];
}

function getRuleExcludedMerchantIds(
  record?: null | Partial<TaxRuleConfigVo>,
): string[] {
  return getRuleExtMerchantIds(record, 'excludedMerchantIds').filter(
    (item) => item !== PLATFORM_MERCHANT_VALUE,
  );
}

function getRulePaymentChannelCodes(
  record?: null | Partial<TaxRuleConfigVo>,
): string[] {
  const channelCodes = getRuleExtStringList(record, 'paymentChannelCodes');
  return channelCodes.length > 0 ? channelCodes : [ALL_PAYMENT_CHANNELS_VALUE];
}

function getRuleMerchantLabel(record?: null | Partial<TaxRuleConfigVo>) {
  const merchantIds = getRuleMerchantIds(record);
  if (merchantIds.length === 0) {
    return '全部全托商户';
  }
  return merchantIds.map((item) => getMerchantLabel(item)).join('、');
}

function getRuleExcludedMerchantLabel(
  record?: null | Partial<TaxRuleConfigVo>,
) {
  const merchantIds = getRuleExcludedMerchantIds(record);
  if (merchantIds.length === 0) {
    return '-';
  }
  return merchantIds.map((item) => getMerchantLabel(item)).join('、');
}

function getPaymentChannelLabel(value?: null | string) {
  if (value === ALL_PAYMENT_CHANNELS_VALUE) {
    return 'ALL';
  }
  if (!value) {
    return '-';
  }
  return (
    paymentChannelOptions.value.find((item) => item.value === value)?.label ??
    value
  );
}

function getRulePaymentChannelLabel(record?: null | Partial<TaxRuleConfigVo>) {
  const channelCodes = getRulePaymentChannelCodes(record);
  if (channelCodes.includes(ALL_PAYMENT_CHANNELS_VALUE)) {
    return 'ALL';
  }
  return channelCodes.map((item) => getPaymentChannelLabel(item)).join('、');
}

function getDefaultTaxChannelConfigId() {
  return getEnabledTaxChannelConfigs()[0]?.taxChannelConfigId ?? '';
}

/**
 * 取当前渠道配置下已有税务规则的最大优先级。
 */
function getMaxRulePriority(records: TaxRuleConfigVo[]) {
  let maxPriority = 0;
  for (const item of records) {
    const priority = Number(item.priority);
    if (Number.isFinite(priority) && priority > maxPriority) {
      maxPriority = priority;
    }
  }
  return maxPriority;
}

function getRuleTaxChannelConfigId(record: Partial<TaxRuleConfigVo>) {
  if (record.taxChannelConfigId) {
    return record.taxChannelConfigId;
  }

  return (
    getEnabledTaxChannelConfigs().find((item) => {
      return item.taxChannel === record.taxChannel;
    })?.taxChannelConfigId ?? ''
  );
}

function getRuleTaxChannelConfigLabel(
  record?: null | Partial<TaxRuleConfigVo>,
) {
  if (!record) {
    return '-';
  }

  return getTaxChannelConfigLabel(getRuleTaxChannelConfigId(record));
}

function getDefaultCreateFormModel(): CreateFormModel {
  return {
    taxName: '',
    ruleType: getFirstValue(ruleTypeOptions.value, 'DEFAULT_FILING'),
    taxChannelConfigId:
      selectedRuleChannelConfigId.value === 'all'
        ? getDefaultTaxChannelConfigId()
        : selectedRuleChannelConfigId.value,
    merchantIds: [ALL_MERCHANTS_VALUE],
    excludedMerchantIds: [],
    paymentChannelCodes: [ALL_PAYMENT_CHANNELS_VALUE],
    taxRate: undefined,
    priority: 1,
    country: [ALL_COUNTRIES_VALUE],
    paymentMethod: [ALL_PAYMENT_METHODS_VALUE],
    enabled: true,
  };
}

/**
 * 根据税务渠道配置重新计算新增规则可用的下一个优先级。
 */
async function fetchNextRulePriority(taxChannelConfigId: string) {
  if (props.merchantId || !taxChannelConfigId) {
    return 1;
  }

  try {
    const resp = await taxRuleConfigList({
      pageNum: 1,
      pageSize: 200,
      attributionType: props.merchantId ? 1 : 0,
      merchantId: props.merchantId,
      apiScope: apiScope.value,
      taxChannelConfigId,
    });
    return getMaxRulePriority(resp.rows ?? []) + 1;
  } catch {
    const localRows = rows.value.filter((item) => {
      return getRuleTaxChannelConfigId(item) === taxChannelConfigId;
    });
    return getMaxRulePriority(localRows) + 1;
  }
}

function getDefaultChannelFormModel(): ChannelFormModel {
  return {
    alias: '',
    taxChannel: getFirstValue(taxChannelOptions.value, 'anrok'),
    apiKey: '',
    status: 'DISABLED',
  };
}

const merchantRuleTypeDictOptions = getDictOptions(
  DictEnum.merchant_tax_rule_type,
);
const paymentMethodOptions = getDictOptions(DictEnum.payment_method_type);
const platformRuleTypeDictOptions = getDictOptions(
  DictEnum.platform_tax_rule_type,
);
const commonRuleTypeDictOptions = getDictOptions(DictEnum.tax_rule_type);
const taxChannelDictOptions = getDictOptions(DictEnum.tax_channel);

const selectFilterOption: Exclude<SelectProps['filterOption'], boolean> = (
  input,
  option,
) => {
  const keyword = input.toLocaleLowerCase();
  const label = option?.label?.toString().toLocaleLowerCase();
  const value = option?.value?.toString().toLocaleLowerCase();
  return !!(label?.includes(keyword) || value?.includes(keyword));
};

const countrySelectOptions = computed(() => [
  { label: 'ALL', labelWithFlag: 'ALL', value: ALL_COUNTRIES_VALUE },
  ...countryOptionsWithFlag(),
]);

const paymentMethodSelectOptions = computed<TaxConfigOption<string>[]>(() => [
  { label: 'ALL', value: ALL_PAYMENT_METHODS_VALUE },
  ...paymentMethodOptions.map((item) => ({
    label: item.label,
    value: String(item.value),
  })),
]);

const ruleTypeOptions = computed(() => {
  if (props.merchantId) {
    const options =
      merchantRuleTypeDictOptions.length > 0
        ? merchantRuleTypeDictOptions
        : merchantRuleTypeFallbackOptions;
    return options.map((item) => ({ ...item }));
  }
  if (platformRuleTypeDictOptions.length > 0) {
    return platformRuleTypeDictOptions.map((item) => ({ ...item }));
  }
  if (commonRuleTypeDictOptions.length > 0) {
    return commonRuleTypeDictOptions.map((item) => ({ ...item }));
  }
  return meta.value.ruleTypeOptions.map((item) => ({ ...item }));
});

const taxChannelOptions = computed(() => {
  return taxChannelDictOptions.length > 0
    ? taxChannelDictOptions
    : meta.value.taxChannelOptions;
});

const taxChannelConfigOptions = computed(() => {
  return getEnabledTaxChannelConfigs().map((item) => {
    return {
      label: getTaxChannelConfigLabel(item.taxChannelConfigId),
      value: item.taxChannelConfigId,
    };
  });
});

const paymentChannelOptions = computed<TaxConfigOption<string>[]>(() => {
  const optionMap = new Map<string, string>();
  for (const item of paymentChannelRows.value) {
    if (!item.channelCode) {
      continue;
    }
    optionMap.set(item.channelCode, item.channelCode);
  }
  return [...optionMap.entries()].map(([value, label]) => ({
    label,
    value,
  }));
});

const paymentChannelSelectOptions = computed<TaxConfigOption<string>[]>(() => {
  return [
    { label: 'ALL', value: ALL_PAYMENT_CHANNELS_VALUE },
    ...paymentChannelOptions.value,
  ];
});

const createFormModel = ref<CreateFormModel>(getDefaultCreateFormModel());
const channelFormModel = ref<ChannelFormModel>(getDefaultChannelFormModel());

const createRules = computed<Record<string, any>>(() => {
  const rules: Record<string, any> = {
    taxName: [{ required: true, message: '请输入税种名称' }],
    ruleType: [{ required: true, message: '请选择规则类型' }],
    taxChannelConfigId: [{ required: true, message: '请选择税务渠道配置' }],
    priority: [
      { required: true, type: 'number' as const, message: '请选择优先级' },
    ],
  };
  if (requiresTaxRate(createFormModel.value)) {
    rules.taxRate = [
      { required: true, type: 'number' as const, message: '请输入税率' },
    ];
  }
  return rules;
});

const channelRules = computed<Record<string, any>>(() => {
  const rules: Record<string, any> = {
    taxChannel: [{ required: true, message: '请选择税务渠道' }],
    apiKey: [{ required: true, message: '请输入API Key' }],
    status: [{ required: true, message: '请选择状态' }],
  };
  if (!props.merchantId) {
    rules.alias = [{ required: true, message: '请输入渠道别名' }];
  }
  return rules;
});

const channelColumns: ColumnsType<TaxChannelConfigVo> = [
  {
    title: '渠道Code',
    dataIndex: 'taxChannel',
    width: 160,
  },
  {
    title: '渠道别名',
    dataIndex: 'alias',
    width: 220,
  },
  {
    title: '配置ID',
    dataIndex: 'taxChannelConfigId',
    width: 220,
  },
  {
    title: 'API Key',
    dataIndex: 'apiKeyMasked',
    width: 220,
  },
  {
    title: '状态',
    dataIndex: 'status',
    width: 120,
  },
  {
    title: '创建时间',
    dataIndex: 'createTime',
    width: 180,
  },
  {
    title: '操作',
    dataIndex: 'action',
    width: 260,
  },
];

const ruleColumns = computed<ColumnsType<TaxRuleConfigVo>>(() => {
  const columns: ColumnsType<TaxRuleConfigVo> = [
    {
      title: '税种',
      dataIndex: 'taxName',
      width: 220,
    },
    {
      title: '规则类型',
      dataIndex: 'ruleType',
      width: 180,
    },
    {
      title: '税务渠道配置',
      dataIndex: 'taxChannelConfigId',
      width: 220,
    },
    {
      title: '支付渠道',
      dataIndex: 'paymentChannelCodes',
      width: 180,
    },
    {
      title: '税率',
      dataIndex: 'taxRate',
      width: 100,
    },
    {
      title: '优先级',
      dataIndex: 'priority',
      width: 90,
    },
    {
      title: '启用',
      dataIndex: 'enabled',
      width: 80,
    },
    {
      title: '更新时间',
      dataIndex: 'updateTime',
      width: 170,
    },
    {
      title: '操作',
      dataIndex: 'action',
      width: 240,
    },
  ];

  if (!props.merchantId) {
    columns.splice(
      4,
      0,
      {
        title: '生效商户',
        dataIndex: 'merchantId',
        width: 220,
      },
      {
        title: '不生效商户',
        dataIndex: 'excludedMerchantIds',
        width: 220,
      },
    );
  }

  return columns;
});

const ruleTypeFilterOptions = computed(() => {
  return [{ label: '全部规则', value: 'all' }, ...ruleTypeOptions.value];
});

const ruleChannelConfigFilterOptions = computed(() => {
  return [
    { label: '全部渠道配置', value: 'all' },
    ...taxChannelConfigOptions.value,
  ];
});

const statusFilterOptions = computed(() => {
  return [{ label: '全部状态', value: 'all' }, ...meta.value.statusOptions];
});

const channelTypeFilterOptions = computed(() => {
  return [{ label: '全部渠道', value: 'all' }, ...taxChannelOptions.value];
});

const channelModalTitle = computed(() => {
  return channelIsUpdate.value ? '编辑税务渠道配置' : '新增税务渠道配置';
});

const ruleExcludedMerchantDisabled = computed(() => {
  return createFormModel.value.merchantIds.some(
    (item) => item !== ALL_MERCHANTS_VALUE,
  );
});

const hasRuleMerchantScope = computed(() => {
  return (
    createFormModel.value.merchantIds.length > 0 ||
    createFormModel.value.excludedMerchantIds.length > 0
  );
});

const formModalTitle = computed(() => {
  return isUpdate.value ? '编辑税务配置流程' : '新增税务配置流程';
});

const channelTotal = computed(() => channelRows.value.length);
const channelEnabled = computed(
  () => channelRows.value.filter((item) => item.status === 'ENABLED').length,
);
const channelDisabled = computed(
  () => channelTotal.value - channelEnabled.value,
);

const totalRules = computed(() => rows.value.length);
const enabledRules = computed(
  () => rows.value.filter((item) => item.enabled === 1).length,
);

function getOptionLabel(options: TaxConfigOption[], value?: null | string) {
  if (!value) {
    return '-';
  }
  return options.find((item) => item.value === value)?.label ?? value;
}

function getMultiOptionLabel(
  options: TaxConfigOption[],
  value?: null | string,
  allValue = ALL_PAYMENT_METHODS_VALUE,
  labelGetter?: (value: string) => string,
) {
  const values = parseMultiValue(value, allValue);
  if (values.includes(allValue)) {
    return allValue;
  }
  return values
    .map((item) => labelGetter?.(item) ?? getOptionLabel(options, item))
    .join('、');
}

function getPaymentMethodLabel(value?: null | string) {
  return getMultiOptionLabel(
    paymentMethodOptions,
    value,
    ALL_PAYMENT_METHODS_VALUE,
  );
}

function getCountryLabel(value?: null | string) {
  return getMultiOptionLabel([], value, ALL_COUNTRIES_VALUE, getCountry);
}

function getStatusColor(status?: TaxConfigStatus) {
  if (status === 'ENABLED') {
    return 'success';
  }
  if (status === 'DISABLED') {
    return 'default';
  }
  return 'processing';
}

function formatRate(rate?: null | number | string) {
  if (rate === null || rate === undefined || rate === '') {
    return '-';
  }
  return `${rate}%`;
}

function normalizeMeta(resp?: Partial<TaxConfigMeta>): TaxConfigMeta {
  return {
    attributionTypeOptions: resp?.attributionTypeOptions?.length
      ? resp.attributionTypeOptions
      : defaultMeta.attributionTypeOptions,
    ruleTypeOptions: resp?.ruleTypeOptions?.length
      ? resp.ruleTypeOptions
      : defaultMeta.ruleTypeOptions,
    filingTypeOptions: resp?.filingTypeOptions?.length
      ? resp.filingTypeOptions
      : defaultMeta.filingTypeOptions,
    taxChannelOptions: resp?.taxChannelOptions?.length
      ? resp.taxChannelOptions
      : defaultMeta.taxChannelOptions,
    statusOptions: resp?.statusOptions?.length
      ? resp.statusOptions
      : defaultMeta.statusOptions,
  };
}

function toNullableString(value?: null | string) {
  const next = value?.trim() ?? '';
  return next.length > 0 ? next : null;
}

function parseMultiValue(
  value?: null | string,
  allValue = ALL_COUNTRIES_VALUE,
) {
  const values =
    value
      ?.split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0) ?? [];

  if (
    values.length === 0 ||
    values.some((item) => item.toLocaleUpperCase() === allValue)
  ) {
    return [allValue];
  }
  return [...new Set(values)];
}

function joinMultiValue(values: string[], allValue: string) {
  const normalized = normalizeAllSelection(values);
  if (
    normalized.length === 0 ||
    normalized.some((item) => item.toLocaleUpperCase() === allValue)
  ) {
    return null;
  }
  return normalized.join(',');
}

function normalizeCountryValue(values: string[]) {
  return joinMultiValue(values, ALL_COUNTRIES_VALUE) ?? ALL_COUNTRIES_VALUE;
}

function normalizePaymentMethodValue(values: string[]) {
  return joinMultiValue(values, ALL_PAYMENT_METHODS_VALUE);
}

function normalizePaymentMethodUpdateValue(values: string[]) {
  return normalizePaymentMethodValue(values) ?? '';
}

function getStringOrEmpty(value?: null | string) {
  return value ?? '';
}

function getStringOrUndefined(value?: null | string) {
  return value || undefined;
}

function toCreateFormModel(record: TaxRuleConfigVo): CreateFormModel {
  const merchantIds = getRuleMerchantIds(record);
  return {
    taxName: getStringOrEmpty(record.taxName),
    ruleType:
      record.ruleType ?? getFirstValue(ruleTypeOptions.value, 'DEFAULT_FILING'),
    taxChannelConfigId: getRuleTaxChannelConfigId(record),
    taxRate:
      record.taxRate === null || record.taxRate === undefined
        ? undefined
        : Number(record.taxRate),
    priority: Number(record.priority ?? 99),
    country: parseMultiValue(record.country, ALL_COUNTRIES_VALUE),
    paymentMethod: parseMultiValue(
      getStringOrUndefined(record.paymentMethod),
      ALL_PAYMENT_METHODS_VALUE,
    ),
    merchantIds: merchantIds.length > 0 ? merchantIds : [ALL_MERCHANTS_VALUE],
    excludedMerchantIds: getRuleExcludedMerchantIds(record),
    paymentChannelCodes: getRulePaymentChannelCodes(record),
    enabled: record.enabled === 1,
  };
}

function toChannelFormModel(
  record: Partial<TaxChannelConfigVo>,
): ChannelFormModel {
  return {
    alias: record.alias ?? '',
    taxChannel:
      record.taxChannel ?? getFirstValue(taxChannelOptions.value, 'anrok'),
    apiKey: '',
    status: record.status ?? getFirstValue(meta.value.statusOptions, 'ENABLED'),
  };
}

function normalizeMerchantIds(values: string[]) {
  if (values.includes(ALL_MERCHANTS_VALUE)) {
    return [];
  }
  return values.filter((item) => item !== PLATFORM_MERCHANT_VALUE);
}

function normalizeAllSelection(values?: string[]) {
  if (!values || values.length <= 1 || !values.includes(ALL_MERCHANTS_VALUE)) {
    return values ?? [];
  }
  return values.at(-1) === ALL_MERCHANTS_VALUE
    ? [ALL_MERCHANTS_VALUE]
    : values.filter((item) => item !== ALL_MERCHANTS_VALUE);
}

function normalizePaymentChannelCodes(values: string[]) {
  const normalized = normalizeAllSelection(values);
  if (
    normalized.length === 0 ||
    normalized.includes(ALL_PAYMENT_CHANNELS_VALUE)
  ) {
    return [];
  }
  return normalized;
}

function buildRuleExt(model: CreateFormModel) {
  const paymentChannelCodes = normalizePaymentChannelCodes(
    model.paymentChannelCodes,
  );
  if (paymentChannelCodes.length === 0) {
    return '{}';
  }
  return JSON.stringify({ paymentChannelCodes });
}

function validateRuleMerchantScope() {
  if (props.merchantId || hasRuleMerchantScope.value) {
    return true;
  }
  message.error('生效商户和不生效商户必须至少选择一个');
  return false;
}

function buildCreatePayload(model: CreateFormModel): TaxRuleConfigInsertBo {
  const targetMerchantIds = normalizeMerchantIds(model.merchantIds);
  const taxRateRequired = requiresTaxRate(model);
  return {
    ruleType: model.ruleType,
    enabled: model.enabled ? 1 : 0,
    priority: Number(model.priority),
    entityId: null,
    paymentMethod: taxRateRequired
      ? normalizePaymentMethodValue(model.paymentMethod)
      : null,
    country: normalizeCountryValue(model.country),
    region: null,
    taxChannelConfigId: model.taxChannelConfigId,
    // 非支付方式税率规则不该带支付方式/渠道，否则 clink-tax 会把默认规则误限制到残留值
    merchantId:
      props.merchantId || targetMerchantIds.length !== 1
        ? null
        : targetMerchantIds[0],
    merchantIds: props.merchantId ? [] : targetMerchantIds,
    excludedMerchantIds: props.merchantId ? [] : model.excludedMerchantIds,
    apiScope: apiScope.value,
    taxRate:
      taxRateRequired && model.taxRate !== undefined
        ? Number(model.taxRate)
        : null,
    taxName: toNullableString(model.taxName),
    jurisdictionName: null,
    ext: taxRateRequired ? buildRuleExt(model) : '{}',
  };
}

function buildUpdatePayload(
  model: CreateFormModel,
  ruleConfigId: string,
): TaxRuleConfigUpdateBo {
  return {
    ...buildCreatePayload(model),
    paymentMethod: requiresTaxRate(model)
      ? normalizePaymentMethodUpdateValue(model.paymentMethod)
      : '',
    ruleConfigId,
  };
}

function buildChannelPayload(
  model: ChannelFormModel,
): TaxChannelConfigInsertBo {
  return {
    tenantId: null,
    merchantId: props.merchantId ?? null,
    attributionType: props.merchantId ? 1 : 0,
    apiScope: apiScope.value,
    taxChannel: model.taxChannel,
    alias: props.merchantId ? null : model.alias.trim(),
    apiKey: model.apiKey.trim(),
    status: model.status,
    ext: '{}',
  };
}

function buildChannelUpdatePayload(
  model: ChannelFormModel,
  taxChannelConfigId: string,
): TaxChannelConfigUpdateBo {
  return {
    ...buildChannelPayload(model),
    taxChannelConfigId,
  };
}

async function loadMeta() {
  try {
    const resp = await taxConfigMeta(apiScopeParam.value);
    meta.value = normalizeMeta(resp);
  } catch {
    meta.value = normalizeMeta();
  }
}

async function loadChannelData() {
  try {
    channelLoading.value = true;

    const query = {
      pageNum: 1,
      pageSize: 200,
      attributionType: props.merchantId ? 1 : 0,
      merchantId: props.merchantId,
      apiScope: apiScope.value,
      taxChannel:
        selectedChannel.value === 'all' ? undefined : selectedChannel.value,
      alias: channelKeyword.value.trim() || undefined,
      status:
        selectedChannelStatus.value === 'all'
          ? undefined
          : selectedChannelStatus.value,
    };

    const resp = await taxChannelConfigList(query);
    channelRows.value = resp.rows ?? [];
  } catch {
    channelRows.value = [];
  } finally {
    channelLoading.value = false;
  }
}

async function loadPaymentChannelData() {
  if (!showRuleConfig.value) {
    paymentChannelRows.value = [];
    return;
  }

  try {
    paymentChannelRows.value =
      (await chanelConfigListForPlatform({ pageNum: 1, pageSize: 500 })) ?? [];
  } catch {
    paymentChannelRows.value = [];
  }
}

async function loadRuleData() {
  if (props.merchantId) {
    rows.value = [];
    ruleInited.value = false;
    return;
  }

  try {
    ruleLoading.value = true;

    const query = {
      pageNum: 1,
      pageSize: 200,
      attributionType: props.merchantId ? 1 : 0,
      merchantId: props.merchantId,
      apiScope: apiScope.value,
      ruleType:
        selectedRuleType.value === 'all' ? undefined : selectedRuleType.value,
      taxChannelConfigId:
        selectedRuleChannelConfigId.value === 'all'
          ? undefined
          : selectedRuleChannelConfigId.value,
    };

    const resp = await taxRuleConfigList(query);
    rows.value = resp.rows ?? [];
  } catch {
    rows.value = [];
  } finally {
    ruleLoading.value = false;
  }
}

async function loadMerchantOptions() {
  if (props.merchantId) {
    merchantOptions.value = [];
    return;
  }
  try {
    merchantOptions.value =
      (await taxConfigMorMerchantOptions(apiScopeParam.value)) ?? [];
  } catch {
    merchantOptions.value = [];
  }
}

function openChannelCreateModal() {
  channelIsUpdate.value = false;
  editingChannelConfigId.value = '';
  channelFormModel.value = getDefaultChannelFormModel();
  channelModalOpen.value = true;
}

function handleChannelCancel() {
  channelModalOpen.value = false;
  channelFormRef.value?.resetFields();
  channelIsUpdate.value = false;
  editingChannelConfigId.value = '';
}

async function handleChannelConfirm() {
  try {
    channelSubmitting.value = true;
    await channelFormRef.value?.validate();

    if (channelIsUpdate.value && editingChannelConfigId.value) {
      const payload = buildChannelUpdatePayload(
        channelFormModel.value,
        editingChannelConfigId.value,
      );
      await taxChannelConfigUpdate(payload);
    } else {
      const payload = buildChannelPayload(channelFormModel.value);
      await taxChannelConfigAdd(payload);
    }

    channelModalOpen.value = false;
    channelFormRef.value?.resetFields();
    channelIsUpdate.value = false;
    editingChannelConfigId.value = '';
    await loadChannelData();
  } catch {
    message.error('保存渠道配置失败');
  } finally {
    channelSubmitting.value = false;
  }
}

function handleOpenChannelEdit(record: Partial<TaxChannelConfigVo>) {
  const taxChannelConfigId = record.taxChannelConfigId;
  if (!taxChannelConfigId) {
    return;
  }

  channelIsUpdate.value = true;
  editingChannelConfigId.value = taxChannelConfigId;
  channelFormModel.value = toChannelFormModel(record);
  channelModalOpen.value = true;
}

async function handleViewChannelRules(record: Partial<TaxChannelConfigVo>) {
  if (!showRuleConfig.value) {
    return;
  }

  const taxChannelConfigId = record.taxChannelConfigId;
  if (!taxChannelConfigId) {
    return;
  }
  selectedRuleChannelConfigId.value = taxChannelConfigId;
  activeConfigTab.value = 'rule';
  await loadRuleData();
}

async function handleDeleteChannel(record: Partial<TaxChannelConfigVo>) {
  const taxChannelConfigId = record.taxChannelConfigId;
  if (!taxChannelConfigId) {
    return;
  }

  Modal.confirm({
    title: '提示',
    content: '确认删除该税务渠道配置吗？依赖该渠道配置的税务规则也会同步删除。',
    centered: true,
    onOk: async () => {
      try {
        channelDeletingId.value = taxChannelConfigId;
        await taxChannelConfigDelete(taxChannelConfigId, apiScopeParam.value);
        await loadChannelData();
      } finally {
        channelDeletingId.value = '';
      }
    },
  });
}

async function handleToggleChannelStatus(record: Partial<TaxChannelConfigVo>) {
  const taxChannelConfigId = record.taxChannelConfigId;
  if (!taxChannelConfigId) {
    return;
  }

  const currentStatus = (record.status ?? 'DISABLED') as TaxConfigStatus;
  const nextStatus: TaxConfigStatus =
    currentStatus === 'ENABLED' ? 'DISABLED' : 'ENABLED';

  try {
    channelChangingStatusId.value = taxChannelConfigId;
    await taxChannelConfigChangeStatus({
      taxChannelConfigId,
      apiScope: apiScope.value,
      status: nextStatus,
    });
    await loadChannelData();
  } catch {
    message.error('渠道状态更新失败');
  } finally {
    channelChangingStatusId.value = '';
  }
}

async function openRuleCreateModal() {
  if (props.merchantId) {
    return;
  }

  isUpdate.value = false;
  editingRuleConfigId.value = '';
  editingOriginalTaxChannelConfigId.value = '';
  const model = getDefaultCreateFormModel();
  const nextPriority = await fetchNextRulePriority(model.taxChannelConfigId);
  model.priority = nextPriority;
  rulePriorityUpperBound.value = nextPriority;
  createFormModel.value = model;
  createModalOpen.value = true;
}

function handleRuleCreateCancel() {
  createModalOpen.value = false;
  createFormRef.value?.resetFields();
  isUpdate.value = false;
  editingRuleConfigId.value = '';
  editingOriginalTaxChannelConfigId.value = '';
}

async function handleRuleCreateConfirm() {
  if (props.merchantId) {
    return;
  }

  try {
    creating.value = true;
    await createFormRef.value?.validate();
    if (!validateRuleMerchantScope()) {
      return;
    }

    if (isUpdate.value && editingRuleConfigId.value) {
      const payload = buildUpdatePayload(
        createFormModel.value,
        editingRuleConfigId.value,
      );
      await taxRuleConfigUpdate(payload);
    } else {
      const payload = buildCreatePayload(createFormModel.value);
      await taxRuleConfigAdd(payload);
    }

    createModalOpen.value = false;
    createFormRef.value?.resetFields();
    isUpdate.value = false;
    editingRuleConfigId.value = '';
    editingOriginalTaxChannelConfigId.value = '';
    await loadRuleData();
  } catch {
    message.error('保存税务规则失败');
  } finally {
    creating.value = false;
  }
}

async function handleOpenRuleDetail(record: Partial<TaxRuleConfigVo>) {
  if (props.merchantId) {
    return;
  }

  const ruleConfigId = record.ruleConfigId;
  if (!ruleConfigId) {
    return;
  }

  try {
    detailLoading.value = true;
    detailModalOpen.value = true;
    const info = await taxRuleConfigInfo(ruleConfigId, apiScopeParam.value);
    detailRecord.value = info;
  } catch {
    detailRecord.value = record as TaxRuleConfigVo;
  } finally {
    detailLoading.value = false;
  }
}

async function handleOpenRuleEdit(record: Partial<TaxRuleConfigVo>) {
  if (props.merchantId) {
    return;
  }

  const ruleConfigId = record.ruleConfigId;
  if (!ruleConfigId) {
    return;
  }

  try {
    creating.value = true;
    const info = await taxRuleConfigInfo(ruleConfigId, apiScopeParam.value);
    isUpdate.value = true;
    editingRuleConfigId.value = ruleConfigId;
    const model = toCreateFormModel(info);
    editingOriginalTaxChannelConfigId.value = model.taxChannelConfigId;
    const nextPriority = await fetchNextRulePriority(model.taxChannelConfigId);
    rulePriorityUpperBound.value = Math.max(1, nextPriority - 1);
    model.priority = Math.min(
      Math.max(Number(model.priority) || 1, 1),
      rulePriorityUpperBound.value,
    );
    createFormModel.value = model;
    createModalOpen.value = true;
  } catch {
    message.error('获取详情失败');
  } finally {
    creating.value = false;
  }
}

async function handleDeleteRule(record: Partial<TaxRuleConfigVo>) {
  if (props.merchantId) {
    return;
  }

  const ruleConfigId = record.ruleConfigId;
  if (!ruleConfigId) {
    return;
  }

  Modal.confirm({
    title: '提示',
    content: '确认删除该税务配置吗？',
    centered: true,
    onOk: async () => {
      try {
        deletingId.value = ruleConfigId;
        await taxRuleConfigDelete(ruleConfigId, apiScopeParam.value);
        await loadRuleData();
      } finally {
        deletingId.value = '';
      }
    },
  });
}

async function handleToggleRuleEnabled(record: Partial<TaxRuleConfigVo>) {
  if (props.merchantId) {
    return;
  }

  const ruleConfigId = record.ruleConfigId;
  if (!ruleConfigId) {
    return;
  }

  const nextEnabled: 0 | 1 = record.enabled === 1 ? 0 : 1;
  try {
    changingEnabledId.value = ruleConfigId;
    await taxRuleConfigChangeEnabled({
      ruleConfigId,
      apiScope: apiScope.value,
      enabled: nextEnabled,
    });
    await loadRuleData();
  } catch {
    message.error('启用开关更新失败');
  } finally {
    changingEnabledId.value = '';
  }
}

watch(activeConfigTab, async (tab) => {
  if (tab !== 'rule' || ruleInited.value) {
    return;
  }

  ruleInited.value = true;
  await loadRuleData();
});

watch(
  () => props.merchantId,
  (merchantId) => {
    if (merchantId && activeConfigTab.value === 'rule') {
      activeConfigTab.value = 'channel';
    }
  },
  { immediate: true },
);

watch(
  () => createFormModel.value.merchantIds,
  (merchantIds) => {
    const normalized = normalizeAllSelection(merchantIds);
    if (
      normalized.length !== merchantIds.length ||
      normalized.some((item, index) => item !== merchantIds[index])
    ) {
      createFormModel.value.merchantIds = normalized;
      return;
    }
    if (
      ruleExcludedMerchantDisabled.value &&
      createFormModel.value.excludedMerchantIds.length > 0
    ) {
      createFormModel.value.excludedMerchantIds = [];
    }
  },
);

watch(
  () => createFormModel.value.excludedMerchantIds,
  (merchantIds) => {
    const normalized = normalizeAllSelection(merchantIds);
    if (
      normalized.length !== merchantIds.length ||
      normalized.some((item, index) => item !== merchantIds[index])
    ) {
      createFormModel.value.excludedMerchantIds = normalized;
    }
  },
);

watch(
  () => createFormModel.value.taxChannelConfigId,
  async (taxChannelConfigId, previousTaxChannelConfigId) => {
    if (
      !createModalOpen.value ||
      !taxChannelConfigId ||
      taxChannelConfigId === previousTaxChannelConfigId
    ) {
      return;
    }

    const nextPriority = await fetchNextRulePriority(taxChannelConfigId);
    if (createFormModel.value.taxChannelConfigId !== taxChannelConfigId) {
      return;
    }

    const upperBound =
      isUpdate.value &&
      taxChannelConfigId === editingOriginalTaxChannelConfigId.value
        ? Math.max(1, nextPriority - 1)
        : nextPriority;
    rulePriorityUpperBound.value = upperBound;
    createFormModel.value.priority = isUpdate.value
      ? Math.min(
          Math.max(Number(createFormModel.value.priority) || 1, 1),
          upperBound,
        )
      : nextPriority;
  },
);

watch(
  () => createFormModel.value.ruleType,
  () => {
    if (!requiresTaxRate(createFormModel.value)) {
      createFormModel.value.taxRate = undefined;
      createFormRef.value?.clearValidate?.(['taxRate']);
    }
  },
);

watch(
  () => createFormModel.value.paymentMethod,
  (paymentMethods) => {
    const normalized = normalizeAllSelection(paymentMethods);
    if (
      normalized.length !== paymentMethods.length ||
      normalized.some((item, index) => item !== paymentMethods[index])
    ) {
      createFormModel.value.paymentMethod = normalized;
    }
  },
);

watch(
  () => createFormModel.value.paymentChannelCodes,
  (paymentChannelCodes) => {
    const normalized = normalizeAllSelection(paymentChannelCodes);
    if (
      normalized.length !== paymentChannelCodes.length ||
      normalized.some((item, index) => item !== paymentChannelCodes[index])
    ) {
      createFormModel.value.paymentChannelCodes = normalized;
    }
  },
);

watch(
  () => createFormModel.value.country,
  (countries) => {
    const normalized = normalizeAllSelection(countries);
    if (
      normalized.length !== countries.length ||
      normalized.some((item, index) => item !== countries[index])
    ) {
      createFormModel.value.country = normalized;
    }
  },
);

onMounted(async () => {
  await loadMeta();
  await loadMerchantOptions();
  await loadPaymentChannelData();
  createFormModel.value = getDefaultCreateFormModel();
  channelFormModel.value = getDefaultChannelFormModel();
  await loadChannelData();
});
</script>

<template>
  <div class="mt-[16px]">
    <div class="rounded-[6px] border p-[20px]">
      <Tabs v-model:active-key="activeConfigTab">
        <TabPane key="channel" tab="税务渠道配置">
          <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div class="rounded-[6px] bg-[#fafafa] p-4">
              <div class="text-sm text-[#8c8c8c]">渠道总数</div>
              <div class="mt-2 text-2xl font-semibold">{{ channelTotal }}</div>
            </div>
            <div class="rounded-[6px] bg-[#fafafa] p-4">
              <div class="text-sm text-[#8c8c8c]">启用渠道</div>
              <div class="mt-2 text-2xl font-semibold">
                {{ channelEnabled }}
              </div>
            </div>
            <div class="rounded-[6px] bg-[#fafafa] p-4">
              <div class="text-sm text-[#8c8c8c]">停用渠道</div>
              <div class="mt-2 text-2xl font-semibold">
                {{ channelDisabled }}
              </div>
            </div>
          </div>

          <div class="mt-[16px] flex items-center justify-between gap-3">
            <span class="text-lg font-semibold">税务渠道列表</span>
            <Button type="primary" @click="openChannelCreateModal">
              添加税务渠道配置
            </Button>
          </div>

          <div
            class="mt-[16px] flex flex-wrap items-center justify-between gap-3"
          >
            <Space :size="12" wrap>
              <Select
                v-model:value="selectedChannel"
                :options="channelTypeFilterOptions"
                class="w-[200px]"
              />
              <Select
                v-model:value="selectedChannelStatus"
                :options="statusFilterOptions"
                class="w-[160px]"
              />
              <Input
                v-model:value="channelKeyword"
                allow-clear
                class="w-[220px]"
                placeholder="搜索渠道别名"
              />
              <Button type="primary" @click="loadChannelData">查询</Button>
            </Space>
          </div>

          <Table
            :columns="channelColumns"
            :data-source="channelRows"
            :loading="channelLoading"
            :pagination="false"
            class="mt-[16px]"
            row-key="taxChannelConfigId"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'taxChannel'">
                {{ getOptionLabel(taxChannelOptions, record.taxChannel) }}
              </template>

              <template v-if="column.dataIndex === 'alias'">
                {{
                  record.alias ||
                  getOptionLabel(taxChannelOptions, record.taxChannel)
                }}
              </template>

              <template v-if="column.dataIndex === 'taxChannelConfigId'">
                {{ record.taxChannelConfigId || '-' }}
              </template>

              <template v-if="column.dataIndex === 'apiKeyMasked'">
                {{ record.apiKeyMasked || '-' }}
              </template>

              <template v-if="column.dataIndex === 'status'">
                <Tag :color="getStatusColor(record.status)">
                  {{ getOptionLabel(meta.statusOptions, record.status) }}
                </Tag>
              </template>

              <template v-if="column.dataIndex === 'createTime'">
                <LocalTimeTooltip :value="record.createTime || '-'" />
              </template>

              <template v-if="column.dataIndex === 'action'">
                <a-button
                  v-if="showRuleConfig"
                  size="small"
                  type="link"
                  @click="handleViewChannelRules(record)"
                >
                  规则
                </a-button>
                <a-button
                  size="small"
                  type="link"
                  @click="handleOpenChannelEdit(record)"
                >
                  编辑
                </a-button>
                <a-button
                  :loading="
                    channelChangingStatusId === record.taxChannelConfigId
                  "
                  size="small"
                  type="link"
                  @click="handleToggleChannelStatus(record)"
                >
                  {{ record.status === 'ENABLED' ? '停用' : '启用' }}
                </a-button>
                <a-button
                  :loading="channelDeletingId === record.taxChannelConfigId"
                  danger
                  size="small"
                  type="link"
                  @click="handleDeleteChannel(record)"
                >
                  删除
                </a-button>
              </template>
            </template>
          </Table>
        </TabPane>

        <TabPane v-if="showRuleConfig" key="rule" tab="税务规则配置">
          <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div class="rounded-[6px] bg-[#fafafa] p-4">
              <div class="text-sm text-[#8c8c8c]">规则总数</div>
              <div class="mt-2 text-2xl font-semibold">{{ totalRules }}</div>
            </div>
            <div class="rounded-[6px] bg-[#fafafa] p-4">
              <div class="text-sm text-[#8c8c8c]">启用规则</div>
              <div class="mt-2 text-2xl font-semibold">{{ enabledRules }}</div>
            </div>
          </div>

          <div class="mt-[16px] flex items-center justify-between gap-3">
            <span class="text-lg font-semibold">税务配置列表</span>
            <Button type="primary" @click="openRuleCreateModal">
              添加税务规则配置
            </Button>
          </div>

          <div
            class="mt-[16px] flex flex-wrap items-center justify-between gap-3"
          >
            <Space :size="12" wrap>
              <Select
                v-model:value="selectedRuleType"
                :options="ruleTypeFilterOptions"
                class="w-[200px]"
              />
              <Select
                v-model:value="selectedRuleChannelConfigId"
                :options="ruleChannelConfigFilterOptions"
                class="w-[260px]"
              />
              <Button type="primary" @click="loadRuleData">查询</Button>
            </Space>
          </div>

          <Table
            :columns="ruleColumns"
            :data-source="rows"
            :loading="ruleLoading"
            :pagination="false"
            class="mt-[16px]"
            row-key="ruleConfigId"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'taxName'">
                <div class="flex flex-col gap-1">
                  <span class="font-medium">{{ record.taxName || '-' }}</span>
                </div>
              </template>

              <template v-if="column.dataIndex === 'ruleType'">
                {{ getOptionLabel(ruleTypeOptions, record.ruleType) }}
              </template>

              <template v-if="column.dataIndex === 'taxChannelConfigId'">
                {{ getRuleTaxChannelConfigLabel(record) }}
              </template>

              <template v-if="column.dataIndex === 'paymentChannelCodes'">
                {{ getRulePaymentChannelLabel(record) }}
              </template>

              <template v-if="column.dataIndex === 'merchantId'">
                {{ getRuleMerchantLabel(record) }}
              </template>

              <template v-if="column.dataIndex === 'excludedMerchantIds'">
                {{ getRuleExcludedMerchantLabel(record) }}
              </template>

              <template v-if="column.dataIndex === 'taxRate'">
                <span>{{ formatRate(record.taxRate) }}</span>
              </template>

              <template v-if="column.dataIndex === 'priority'">
                {{ record.priority ?? '-' }}
              </template>

              <template v-if="column.dataIndex === 'enabled'">
                <Switch
                  :checked="record.enabled === 1"
                  :loading="changingEnabledId === record.ruleConfigId"
                  @change="handleToggleRuleEnabled(record)"
                />
              </template>

              <template v-if="column.dataIndex === 'updateTime'">
                <LocalTimeTooltip
                  :value="record.updateTime || record.createTime || '-'"
                />
              </template>

              <template v-if="column.dataIndex === 'action'">
                <a-button
                  size="small"
                  type="link"
                  @click="handleOpenRuleDetail(record)"
                >
                  查看
                </a-button>
                <a-button
                  size="small"
                  type="link"
                  @click="handleOpenRuleEdit(record)"
                >
                  编辑
                </a-button>
                <a-button
                  :loading="deletingId === record.ruleConfigId"
                  danger
                  size="small"
                  type="link"
                  @click="handleDeleteRule(record)"
                >
                  删除
                </a-button>
              </template>
            </template>
          </Table>
        </TabPane>
      </Tabs>

      <Modal
        v-model:open="channelModalOpen"
        :confirm-loading="channelSubmitting"
        :title="channelModalTitle"
        @cancel="handleChannelCancel"
        @ok="handleChannelConfirm"
      >
        <Form
          ref="channelFormRef"
          :label-col="{ span: 7 }"
          :model="channelFormModel"
          :rules="channelRules"
          :wrapper-col="{ span: 17 }"
          layout="horizontal"
        >
          <FormItem label="税务渠道" name="taxChannel">
            <Select
              v-model:value="channelFormModel.taxChannel"
              :options="taxChannelOptions"
            />
          </FormItem>
          <FormItem v-if="!props.merchantId" label="渠道别名" name="alias">
            <Input
              v-model:value="channelFormModel.alias"
              placeholder="例如 Anrok-US 主账号"
            />
          </FormItem>
          <FormItem label="API Key" name="apiKey">
            <Input
              v-model:value="channelFormModel.apiKey"
              placeholder="编辑时需要重新输入API Key"
            />
          </FormItem>
          <FormItem label="状态" name="status">
            <Select
              v-model:value="channelFormModel.status"
              :options="meta.statusOptions"
            />
          </FormItem>
        </Form>
      </Modal>

      <Modal
        v-model:open="createModalOpen"
        :confirm-loading="creating"
        :title="formModalTitle"
        @cancel="handleRuleCreateCancel"
        @ok="handleRuleCreateConfirm"
      >
        <Form
          ref="createFormRef"
          :label-col="{ span: 7 }"
          :model="createFormModel"
          :rules="createRules"
          :wrapper-col="{ span: 17 }"
          layout="horizontal"
        >
          <FormItem label="税种名称" name="taxName">
            <Input
              v-model:value="createFormModel.taxName"
              placeholder="请输入税种名称"
            />
          </FormItem>
          <FormItem label="规则类型" name="ruleType">
            <Select
              v-model:value="createFormModel.ruleType"
              :options="ruleTypeOptions"
            />
          </FormItem>
          <FormItem label="税务渠道配置" name="taxChannelConfigId">
            <Select
              v-model:value="createFormModel.taxChannelConfigId"
              :options="taxChannelConfigOptions"
              placeholder="请选择税务渠道配置"
            />
          </FormItem>
          <FormItem
            v-if="!props.merchantId"
            label="生效商户"
            name="merchantIds"
          >
            <Select
              v-model:value="createFormModel.merchantIds"
              :filter-option="selectFilterOption"
              :options="merchantSelectOptions"
              allow-clear
              mode="multiple"
              show-search
              placeholder="选择 ALL 或指定多个商户"
            />
          </FormItem>
          <FormItem
            v-if="!props.merchantId"
            label="不生效商户"
            name="excludedMerchantIds"
          >
            <Select
              v-model:value="createFormModel.excludedMerchantIds"
              :disabled="ruleExcludedMerchantDisabled"
              :filter-option="selectFilterOption"
              :options="merchantSelectOptions"
              allow-clear
              mode="multiple"
              show-search
              placeholder="不生效优先，可选 ALL"
            />
          </FormItem>
          <FormItem
            v-if="requiresTaxRate(createFormModel)"
            label="税率(%)"
            name="taxRate"
          >
            <InputNumber
              v-model:value="createFormModel.taxRate"
              :max="100"
              :min="0"
              :precision="4"
              class="w-full"
            />
          </FormItem>
          <FormItem label="优先级" name="priority">
            <Select
              v-model:value="createFormModel.priority"
              :options="rulePriorityOptions"
              class="w-full"
              placeholder="请选择优先级"
            />
          </FormItem>
          <FormItem
            v-if="requiresTaxRate(createFormModel)"
            label="支付方式"
            name="paymentMethod"
          >
            <Select
              v-model:value="createFormModel.paymentMethod"
              :filter-option="selectFilterOption"
              :options="paymentMethodSelectOptions"
              allow-clear
              max-tag-count="responsive"
              mode="multiple"
              show-search
              placeholder="可选"
            />
          </FormItem>
          <FormItem
            v-if="requiresTaxRate(createFormModel)"
            label="支付渠道"
            name="paymentChannelCodes"
          >
            <Select
              v-model:value="createFormModel.paymentChannelCodes"
              :filter-option="selectFilterOption"
              :options="paymentChannelSelectOptions"
              allow-clear
              max-tag-count="responsive"
              mode="multiple"
              show-search
              placeholder="不限制时选择 ALL"
            />
          </FormItem>
          <FormItem label="国家" name="country">
            <Select
              v-model:value="createFormModel.country"
              :field-names="{ label: 'labelWithFlag' }"
              :filter-option="selectFilterOption"
              :options="countrySelectOptions"
              allow-clear
              max-tag-count="responsive"
              mode="multiple"
              show-search
              placeholder="可选"
            />
          </FormItem>
          <FormItem label="启用开关" name="enabled">
            <Switch v-model:checked="createFormModel.enabled" />
          </FormItem>
        </Form>
      </Modal>

      <Modal
        v-model:open="detailModalOpen"
        :footer="null"
        :title="`税务配置详情 - ${detailRecord?.taxName || '-'}`"
        @cancel="detailModalOpen = false"
      >
        <div v-if="detailLoading" class="py-8 text-center text-[#8c8c8c]">
          加载中...
        </div>
        <div v-else class="grid grid-cols-1 gap-2 md:grid-cols-2">
          <div>税种名称：{{ detailRecord?.taxName || '-' }}</div>
          <div>
            规则类型：{{
              getOptionLabel(ruleTypeOptions, detailRecord?.ruleType)
            }}
          </div>
          <div>
            税务渠道配置：{{ getRuleTaxChannelConfigLabel(detailRecord) }}
          </div>
          <div v-if="!props.merchantId">
            生效商户：{{ getRuleMerchantLabel(detailRecord) }}
          </div>
          <div v-if="!props.merchantId">
            不生效商户：{{ getRuleExcludedMerchantLabel(detailRecord) }}
          </div>
          <div>税率：{{ formatRate(detailRecord?.taxRate) }}</div>
          <div>优先级：{{ detailRecord?.priority ?? '-' }}</div>
          <div>启用：{{ detailRecord?.enabled === 1 ? '是' : '否' }}</div>
          <div>国家：{{ getCountryLabel(detailRecord?.country) }}</div>
          <div>
            支付方式：{{ getPaymentMethodLabel(detailRecord?.paymentMethod) }}
          </div>
          <div>支付渠道：{{ getRulePaymentChannelLabel(detailRecord) }}</div>
          <div>
            更新时间：<LocalTimeTooltip
              :value="
                detailRecord?.updateTime || detailRecord?.createTime || '-'
              "
            />
          </div>
        </div>
      </Modal>
    </div>
  </div>
</template>
