<!-- eslint-disable unicorn/prefer-ternary -->
<script setup lang="tsx">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';
import type { DictOption } from '#/store/dict';

import { computed } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import { QuestionCircleOutlined } from '@ant-design/icons-vue';
import { Button, Popconfirm, Select, Space, Switch, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { $t } from '#/locales';
import { getDictOptions } from '#/utils/dict';

import { ALL_VALUE, allOption, countryOptionsWithAll } from '../router/common';
import addPaymentMethodModal from './add-payment-method-modal.vue';
import { renderCountry, renderPaymentMethod } from './common';

const props = defineProps<{ channelCode: string }>();

function handleAllOrValueChange(v: string[], field: string, row: any) {
  // 已经选择了其他的项目
  if (v.length >= 2 && v.includes(ALL_VALUE)) {
    row[field] = v.filter((item) => item !== ALL_VALUE);
    // 选中all 的情况
    if (v[v.length - 1] === ALL_VALUE) {
      row[field] = [ALL_VALUE];
    }
  }
}

function dictWithAll(dict: DictOption[]) {
  const options = dict.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
  options.unshift(allOption);
  return options;
}

const paymentMethodOptions = computed(() => {
  const dict = getDictOptions(DictEnum.payment_method_type);
  return dictWithAll(dict);
});

const schemaOptions = computed(() => {
  const dict = getDictOptions(DictEnum.card_scheme_type);
  return dictWithAll(dict);
});

const currencyOptions = computed(() => {
  const dict = getDictOptions(DictEnum.currency_type);
  return dictWithAll(dict);
});

function renderArray(
  arr: string[],
  options: { label: string; value: number | string }[],
) {
  const temp = (arr ?? []).map((item: string) => {
    return options.find((opt) => opt.value === item)?.label ?? item;
  });
  return (
    <div class="flex flex-wrap gap-x-1 gap-y-2">
      {temp.map((item) => (
        <Tag key={item}>{item}</Tag>
      ))}
    </div>
  );
}

/**
 * select浮层需要跟随滚动
 * parent会限制在单元格内 需要挂在到弹窗的滚动元素
 */
function getModalScrollContainer() {
  return (
    (document.querySelector(
      'div.relative.min-h-40.flex-1.overflow-y-auto',
    ) as HTMLElement) ?? document.body
  );
}

function getSupportsPasswordlessPaymentValue(
  row: Record<string, any>,
): boolean {
  if (row?.paymentMethod === 'CARD') {
    return true;
  }
  if (!isPasswordlessSupportedByScope(row?.paymentMethod)) {
    return false;
  }
  return row?.supportsPasswordlessPayment === true;
}

function setSupportsPasswordlessPaymentValue(
  row: Record<string, any>,
  value: boolean,
) {
  if (row?.paymentMethod === 'CARD') {
    row.supportsPasswordlessPayment = true;
    return;
  }
  row.supportsPasswordlessPayment =
    isPasswordlessSupportedByScope(row?.paymentMethod) && value;
}

function isPasswordlessSupportedByScope(paymentMethod?: string): boolean {
  if (paymentMethod === 'CARD') {
    return true;
  }
  return scopeMap[paymentMethod ?? '']?.subscriptionSupported === true;
}

function normalizePasswordlessRow(row: Record<string, any>) {
  // 免密开关受支付方式订阅能力限制，展示禁用时也要同步行数据，避免保存旧 true。
  setSupportsPasswordlessPaymentValue(
    row,
    row?.supportsPasswordlessPayment === true,
  );
}

function normalizePasswordlessRows() {
  const tableData = tableApi.grid.getTableData?.();
  (tableData?.fullData ?? []).forEach((row: Record<string, any>) => {
    normalizePasswordlessRow(row);
  });
}

const gridOptions: VxeGridProps = {
  editConfig: {
    // 触发编辑的方式
    trigger: 'click',
    // 触发编辑的模式
    mode: 'row',
    showStatus: true,
  },
  border: true,
  rowConfig: {
    drag: true,
    isCurrent: false,
    isHover: false,
  },
  checkboxConfig: {},
  editRules: {
    cardSchemeList: [
      { required: true, message: $t('ui.formRules.selectRequired') },
    ],
    currencyList: [
      { required: true, message: $t('ui.formRules.selectRequired') },
    ],
    countryCodeList: [
      { required: true, message: $t('ui.formRules.selectRequired') },
    ],
  },
  columns: [
    // {
    //   type: 'checkbox',
    //   width: 60,
    // },
    // {
    //   dragSort: true,
    //   title: '排序',
    //   width: 60,
    // },
    {
      field: 'paymentMethod',
      title: $t('merchant.route.paymentmethod'),
      align: 'left',
      slots: {
        default: ({ row }) => {
          return renderPaymentMethod(
            row.paymentMethod,
            paymentMethodOptions.value,
          );
        },
      },
    },
    {
      field: 'cardSchemeList',
      title: $t('merchant.route.cardType'),
      align: 'left',
      editRender: {},
      slots: {
        default: ({ row }) => {
          if (row.paymentMethod === 'CARD') {
            return renderArray(row.cardSchemeList, schemaOptions.value);
          }
          return <span>-</span>;
        },
        edit: (props) => {
          const { row, $grid } = props;
          if (row.paymentMethod === 'CARD') {
            return (
              <Select
                class="w-full"
                getPopupContainer={getModalScrollContainer}
                mode="multiple"
                onChange={(v: any) => {
                  $grid?.updateStatus(props);
                  handleAllOrValueChange(v, 'cardSchemeList', row);
                }}
                optionFilterProp="label"
                options={schemaOptions.value}
                placeholder={$t('ui.formRules.selectRequired')}
                showSearch={true}
                v-model:value={row.cardSchemeList}
              />
            );
          }

          return <span>-</span>;
        },
      },
    },
    {
      field: 'currencyList',
      title: $t('merchant.route.currency'),
      align: 'left',
      editRender: {},
      slots: {
        default: ({ row }) => {
          return renderArray(row.currencyList, currencyOptions.value);
        },
        edit: (props) => {
          const { row, $grid } = props;

          let options = currencyOptions.value;
          // 限制范围
          // 空代表不限制范围
          if (scopeMap[row.paymentMethod]?.currencyRange) {
            options = options.filter((item) => {
              if (item.value === ALL_VALUE) {
                return true;
              }
              return scopeMap[row.paymentMethod]?.currencyRange?.includes(
                item.value as string,
              );
            });
          }

          return (
            <Select
              class="w-full"
              getPopupContainer={getModalScrollContainer}
              mode="multiple"
              onChange={(v: any) => {
                $grid?.updateStatus(props);
                handleAllOrValueChange(v, 'currencyList', row);
              }}
              optionFilterProp="label"
              options={options}
              placeholder={$t('ui.formRules.selectRequired')}
              showSearch={true}
              v-model:value={row.currencyList}
            />
          );
        },
      },
    },
    {
      field: 'countryCodeList',
      title: $t('merchant.route.country'),
      align: 'left',
      editRender: {},
      slots: {
        default: ({ row }) => {
          return renderCountry(row.countryCodeList);
        },
        edit: (props) => {
          const { row, $grid } = props;

          let options = countryOptionsWithAll();
          // 限制范围
          // 空代表不限制范围
          if (scopeMap[row.paymentMethod]?.countryRange) {
            options = options.filter((item) => {
              if (item.value === ALL_VALUE) {
                return true;
              }
              return scopeMap[row.paymentMethod]?.countryRange?.includes(
                item.value,
              );
            });
          }

          return (
            <Select
              class="w-full"
              fieldNames={{
                label: 'labelWithFlag',
                value: 'value',
              }}
              getPopupContainer={getModalScrollContainer}
              mode="multiple"
              onChange={(v: any) => {
                $grid?.updateStatus(props);
                handleAllOrValueChange(v, 'countryCodeList', row);
              }}
              optionFilterProp="label"
              options={options}
              placeholder={$t('ui.formRules.selectRequired')}
              showSearch={true}
              v-model:value={row.countryCodeList}
            />
          );
        },
      },
    },
    {
      field: 'supportsPasswordlessPayment',
      title: $t('merchant.route.supportsPasswordlessPayment'),
      width: 120,
      align: 'left',
      slots: {
        default: (props) => {
          const { row, $grid } = props;

          return (
            <Switch
              checked={getSupportsPasswordlessPaymentValue(row)}
              disabled={
                row.paymentMethod === 'CARD' ||
                !isPasswordlessSupportedByScope(row.paymentMethod)
              }
              onChange={(value) => {
                setSupportsPasswordlessPaymentValue(row, value as boolean);
                $grid?.updateStatus(props);
              }}
            />
          );
        },
      },
    },
    {
      field: 'action',
      title: $t('pages.common.action'),
      width: 100,
      slots: {
        default: ({ $table, row }) => {
          function handleDelete() {
            $table.remove(row);
          }
          const disabled = $table.getTableData().tableData.length === 1;

          return (
            <Popconfirm
              disabled={disabled}
              getPopupContainer={getModalScrollContainer}
              onConfirm={handleDelete}
              placement="left"
              title={$t('pages.common.confirmDelete')}
            >
              <Button danger={true} disabled={disabled} size={'small'}>
                {$t('pages.common.delete')}
              </Button>
            </Popconfirm>
          );
        },
      },
    },
  ],
  // height: 500,
  keepSource: true,
  pagerConfig: {
    enabled: false,
  },
  proxyConfig: {
    enabled: true,
  },
  toolbarConfig: {
    enabled: false,
  },
  showOverflow: false,
  cellConfig: {
    // 保持高度 防止进入编辑模式会有一个撑开的效果
    height: 'auto' as any,
  },
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
});

const [AddPaymentMethodModal, addPaymentMethodModalApi] = useVbenModal({
  connectedComponent: addPaymentMethodModal,
});

async function handleAdd() {
  const tableData = tableApi.grid.getTableData();
  // 当前有的支付方式
  const tablePaymentMethods = new Set(
    tableData.fullData.map((item) => item.paymentMethod),
  );
  // 所有的支付方式
  const allSupportPaymentMethods = Object.keys(scopeMap);
  // 取差集
  const diffPaymentMethods = allSupportPaymentMethods.filter(
    (item) => !tablePaymentMethods.has(item),
  );
  console.log(diffPaymentMethods);
  addPaymentMethodModalApi
    .setData({
      paymentMethodList: diffPaymentMethods,
      channelCode: props.channelCode,
    })
    .open();
}

async function handleAddCallback(
  paymentMethod: string,
  otherExtraData: Record<string, string>,
) {
  const record: Record<string, any> = {
    paymentMethod,
    cardSchemeList: [ALL_VALUE],
    currencyList: [ALL_VALUE],
    countryCodeList: [ALL_VALUE],
    supportsPasswordlessPayment: paymentMethod === 'CARD',
    ext:
      Object.keys(otherExtraData).length > 0
        ? JSON.stringify(otherExtraData)
        : null,
  };
  normalizePasswordlessRow(record);

  // 新增一行 -1代表到底部
  const { row: newRow } = await tableApi.grid.insertAt(record, -1);
  // 进入编辑状态
  await tableApi.grid.setEditCell(newRow, 'currencyList');
}

// 限制新增的范围
let scopeMap: MerchantChannelCoinfig['paymentMethodScopeMap'] = {};
function setScopeMap(map: MerchantChannelCoinfig['paymentMethodScopeMap']) {
  scopeMap = map ?? {};
  normalizePasswordlessRows();
}

const couldNotAdd = () => {
  return (
    tableApi.grid.getTableData?.()?.fullData?.length ===
    Object.keys(scopeMap).length
  );
};

defineExpose({
  tableApiGetter: () => tableApi,
  setScopeMap,
});
</script>

<template>
  <div :class="cn('mb-10 rounded-[6px] border p-4')">
    <div class="flex items-center justify-between">
      <!--
      https://github.com/x-extends/vxe-table/issues/1752#issuecomment-1623165630
      因为编辑表格判断点击单元格之外的元素会取消编辑状态，此时需要事件拦截，
      vxe-table 提供了更加简单的方法，
      只需要在弹出框（不属于单元格之内的元素）添加class=vxe-table--ignore-clear 即可，
      以 element-plus el-select 为例，设置 popper-class 为 "vxe-table--ignore-clear" 可以解决。
      需要更高级拦截方法可以参考 https://vxetable.cn/#/table/interceptor/api。
      -->
      <div class="text-sm font-medium text-[#1a1a1a99]">
        <QuestionCircleOutlined />
        {{ $t('merchant.paymentType.table.clickToEdit') }}
      </div>
      <Space class="vxe-table--ignore-clear">
        <a-button :disabled="couldNotAdd()" type="primary" @click="handleAdd">
          {{ $t('merchant.paymentType.table.add') }}
        </a-button>
      </Space>
    </div>
    <BasicTable />
    <AddPaymentMethodModal @select="handleAddCallback" />
  </div>
</template>
