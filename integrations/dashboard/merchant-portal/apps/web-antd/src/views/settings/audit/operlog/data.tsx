import type { VxeColumnGetter } from '#/adapter/vxe-table';
import type { DescItem } from '#/components/description';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Tag } from 'ant-design-vue';

import { LocalTimeTooltip } from '#/components/common';
import {
  renderDict,
  renderHttpMethodTag,
  renderJsonPreview2,
} from '#/utils/render';

/**
 * 查询使用
 */
export const operationStatusOptions = [
  { label: $t('pages.common.success'), value: 'success' },
  { label: $t('pages.common.failed'), value: 'failed' },
];

export const columns: VxeColumnGetter = () => [
  {
    field: 'serviceModule',
    title: $t('settings.audit.systemModule'),
    slots: {
      default: ({ row }) => {
        return renderDict(row.serviceModule, DictEnum.sys_log_service_module);
      },
    },
  },
  {
    title: $t('settings.audit.operationType'),
    field: 'businessType',
    slots: {
      default: ({ row }) => {
        return renderDict(
          row.businessType ?? '',
          DictEnum.sys_log_business_type,
        );
      },
    },
  },
  {
    field: 'operatorName',
    title: $t('settings.audit.operator'),
    width: 160,
    slots: {
      default: ({ row }) => {
        return (
          <span style={{ fontFamily: 'monospace' }}>{row.operatorName}</span>
        );
      },
    },
  },
  { field: 'ipAddress', title: $t('settings.audit.ipAddress') },
  {
    field: 'resourceId',
    title: $t('settings.audit.resourceId'),
    formatter: ({ cellValue }) => cellValue ?? '-',
  },
  {
    field: 'status',
    title: $t('pages.common.status'),
    slots: {
      default: ({ row }) => {
        if (row.statusCode !== 'success') {
          return <Tag color="error">{$t('pages.common.failed')}</Tag>;
        }
        return <Tag color="success">{$t('pages.common.success')}</Tag>;
      },
    },
  },
  {
    field: 'operateTime',
    title: $t('settings.audit.createDate'),
    sortable: true,
    slots: {
      default: ({ row }) => {
        return <LocalTimeTooltip value={row.operateTime} />;
      },
    },
  },
  {
    field: 'duration',
    title: $t('settings.audit.operationTime'),
    sortable: true,
    formatter({ cellValue }) {
      return `${cellValue} ms`;
    },
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: $t('pages.common.action'),
    width: 120,
  },
];

export const descSchema: DescItem[] = [
  {
    field: 'resourceId',
    label: 'Resource ID',
    show: (data) => {
      return data && data.resourceId;
    },
  },
  {
    field: 'statusCode',
    label: $t('pages.common.status'),
    render(value) {
      if (value !== 'success') {
        return <Tag color="error">{$t('pages.common.failed')}</Tag>;
      }
      return <Tag color="success">{$t('pages.common.success')}</Tag>;
    },
  },
  {
    field: 'serviceModule',
    label: $t('settings.audit.systemModule'),
    labelMinWidth: 80,
    render(value, { businessType }) {
      const operType = renderDict(businessType ?? '0', DictEnum.SYS_OPER_TYPE);
      return (
        <div class="flex items-center">
          <Tag>{value ?? 'unknown'}</Tag>
          {operType}
        </div>
      );
    },
  },
  {
    field: 'operatorName',
    label: $t('settings.audit.operator'),
  },
  {
    field: 'operUrl',
    label: $t('settings.audit.operationUrl'),
    render(_, data) {
      const { requestUrl, httpMethod } = data;
      const methodTag = renderHttpMethodTag(httpMethod ?? 'GET');
      return (
        <span>
          {methodTag} {requestUrl}
        </span>
      );
    },
  },
  {
    field: 'errorStack',
    label: $t('settings.audit.errorStack'),
    render(value) {
      return (
        <div class="max-h-[300px] overflow-y-auto font-bold text-red-600">
          {value}
        </div>
      );
    },
    show: (data) => {
      return data && data.errorStack;
    },
  },
  /**
   * 默认word-break: break-word;会导致json预览样式异常
   */
  {
    field: 'requestParams',
    label: $t('settings.audit.request'),
    render(value) {
      return (
        <div class="max-h-[300px] w-full overflow-y-auto">
          {renderJsonPreview2(value ?? '')}
        </div>
      );
    },
    show: (data) => {
      return data && data.requestParams;
    },
  },
  {
    field: 'responseBody',
    label: $t('settings.audit.response'),
    render(value = '') {
      return (
        <div class="max-h-[300px] w-full overflow-y-auto">
          {renderJsonPreview2(value)}
        </div>
      );
    },
    show(data) {
      return data && data.responseBody;
    },
  },
  {
    label: 'UserAgent',
    field: 'userAgent',
  },
  {
    field: 'duration',
    label: $t('settings.audit.operationTime'),
    render(value) {
      return `${value} ms`;
    },
  },
  {
    field: 'ipAddress',
    label: $t('settings.audit.ipAddress'),
  },
  {
    field: 'operateTime',
    label: $t('settings.audit.createDate'),
    render(value) {
      return <LocalTimeTooltip value={value} />;
    },
  },
];
