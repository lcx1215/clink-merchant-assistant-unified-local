import type { VxeGridProps } from '#/adapter/vxe-table';

import type {
  MerchantRule,
  RuleAction,
  RuleType,
} from '#/api/risk/model';

import { $t } from '@vben/locales';

import { h } from 'vue';
import { Switch, Tag } from 'ant-design-vue';

type ActionColumnHandlers = {
  onEdit: (row: MerchantRule) => void;
  onDelete: (row: MerchantRule) => void;
  onToggle: (row: MerchantRule, enabled: boolean) => Promise<void> | void;
};

const RULE_TYPE_COLOR: Record<RuleType, string> = {
  LIST: 'blue',
  FREQUENCY: 'purple',
};

const ACTION_COLOR: Record<RuleAction, string> = {
  ALLOW: 'green',
  REJECT: 'red',
  REQUEST_3DS: 'orange',
};

function formatBlockDuration(row: MerchantRule) {
  const payload = row.frequencyPayload;
  if (row.ruleType !== 'FREQUENCY'
    || row.action !== 'REJECT'
    || !payload?.blockDurationUnit) {
    return '';
  }
  if (payload.blockDurationUnit === 'PERMANENT') {
    return $t('page.riskControl.windowUnit.permanent');
  }
  if (!payload.blockDuration) {
    return '';
  }
  const unitLabel =
    payload.blockDurationUnit === 'MINUTE'
      ? $t('page.riskControl.windowUnit.minute')
      : payload.blockDurationUnit === 'HOUR'
        ? $t('page.riskControl.windowUnit.hour')
        : $t('page.riskControl.windowUnit.day');
  return `${payload.blockDuration} ${unitLabel}`;
}

export function buildColumns(
  handlers: ActionColumnHandlers,
): VxeGridProps['columns'] {
  return [
    {
      type: 'seq',
      field: 'priority',
      title: $t('page.riskControl.rulesPage.columns.priority'),
      width: 90,
      // 行内拖拽手柄列
      dragSort: true,
      slots: {
        default: ({ row }: { row: MerchantRule }) => {
          return h(
            'span',
            { class: 'flex items-center gap-1 text-gray-500' },
            [
              h('span', { class: 'cursor-grab select-none' }, '⋮⋮'),
              h('span', String(row.priority ?? '-')),
            ],
          );
        },
      },
    },
    {
      field: 'name',
      title: $t('page.riskControl.rulesPage.columns.name'),
      minWidth: 200,
    },
    {
      field: 'ruleType',
      title: $t('page.riskControl.rulesPage.columns.type'),
      width: 130,
      slots: {
        default: ({ row }: { row: MerchantRule }) =>
          h(
            Tag,
            { color: RULE_TYPE_COLOR[row.ruleType] },
            {
              default: () =>
                row.ruleType === 'LIST'
                  ? $t('page.riskControl.ruleType.list')
                  : $t('page.riskControl.ruleType.frequency'),
            },
          ),
      },
    },
    {
      field: 'hitCount7d',
      title: $t('page.riskControl.rulesPage.columns.hitCount7d'),
      width: 120,
      align: 'right',
      slots: {
        default: ({ row }: { row: MerchantRule }) =>
          h('span', String(row.hitCount7d ?? 0)),
      },
    },
    {
      field: 'action',
      title: $t('page.riskControl.rulesPage.columns.action'),
      width: 180,
      slots: {
        default: ({ row }: { row: MerchantRule }) => {
          const label =
            row.action === 'ALLOW'
              ? $t('page.riskControl.action.allow')
              : row.action === 'REJECT'
                ? $t('page.riskControl.action.reject')
                : $t('page.riskControl.action.request3ds');
          const blockDuration = formatBlockDuration(row);
          return h('div', { class: 'flex flex-col gap-1' }, [
            h(
              Tag,
              { color: ACTION_COLOR[row.action] ?? 'default', class: 'w-fit' },
              { default: () => label },
            ),
            blockDuration
              ? h(
                  'span',
                  { class: 'text-xs text-gray-500 leading-none' },
                  `${$t('page.riskControl.rulesPage.form.blockDuration')}: ${blockDuration}`,
                )
              : null,
          ]);
        },
      },
    },
    {
      field: 'enabled',
      title: $t('page.riskControl.rulesPage.columns.status'),
      width: 110,
      slots: {
        default: ({ row }: { row: MerchantRule }) =>
          h(Switch, {
            checked: !!row.enabled,
            'onUpdate:checked': (val) => handlers.onToggle(row, !!val),
          }),
      },
    },
    {
      field: 'actions',
      title: $t('page.riskControl.common.actions'),
      width: 140,
      fixed: 'right',
      slots: {
        default: ({ row }: { row: MerchantRule }) =>
          h('div', { class: 'flex gap-2' }, [
            h(
              'a',
              {
                class: 'text-blue-600',
                onClick: () => handlers.onEdit(row),
              },
              $t('page.riskControl.common.edit'),
            ),
            h(
              'a',
              {
                class: 'text-red-500',
                onClick: () => handlers.onDelete(row),
              },
              $t('page.riskControl.common.delete'),
            ),
          ]),
      },
    },
  ];
}
