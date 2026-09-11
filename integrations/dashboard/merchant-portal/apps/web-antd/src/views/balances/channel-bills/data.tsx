import type { VxeColumnGetter } from '#/adapter/vxe-table';
import type { PspBillRow } from '#/api/system/pspbill/model';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { LocalTimeTooltip } from '#/components/common';
import { renderDict } from '#/utils/render';

import ChannelPill from './components/channel-pill.vue';
import { formatFileSize } from './helpers';

export const columns: VxeColumnGetter = () => [
  {
    title: $t('balance.channelBills.column.period'),
    field: 'dataDay',
    minWidth: 120,
    slots: {
      default: ({ row }: { row: PspBillRow }) => (
        <b class="text-[#1e293b]">{(row.dataDay ?? '').slice(0, 7)}</b>
      ),
    },
  },
  {
    title: $t('balance.channelBills.column.channel'),
    field: 'channelCode',
    minWidth: 160,
    slots: {
      default: ({ row }: { row: PspBillRow }) => (
        <ChannelPill code={row.channelCode} />
      ),
    },
  },
  {
    title: $t('balance.channelBills.column.dataType'),
    field: 'dataType',
    minWidth: 120,
    slots: {
      default: ({ row }: { row: PspBillRow }) =>
        row.dataType === undefined ||
        row.dataType === null ||
        row.dataType === ''
          ? '-'
          : renderDict(row.dataType, DictEnum.channel_bill_type),
    },
  },
  {
    title: $t('balance.channelBills.column.fileSize'),
    field: 'fileSize',
    minWidth: 110,
    slots: {
      default: ({ row }: { row: PspBillRow }) => (
        <span class="font-mono text-[#6b7280]">
          {formatFileSize(row.fileSize)}
        </span>
      ),
    },
  },
  {
    title: $t('balance.channelBills.column.fetchTime'),
    field: 'fetchTime',
    minWidth: 160,
    slots: {
      default: ({ row }: { row: PspBillRow }) => (
        <span class="text-[12.5px] text-[#6b7280]">
          <LocalTimeTooltip value={row.fetchTime ?? row.createTime} />
        </span>
      ),
    },
  },
  {
    title: $t('pages.common.action'),
    field: 'actions',
    width: 140,
    fixed: 'right',
    slots: { default: 'actions' },
  },
];
