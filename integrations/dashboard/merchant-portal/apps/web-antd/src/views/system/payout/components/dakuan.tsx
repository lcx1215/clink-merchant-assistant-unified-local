import type { PropType } from 'vue';

import { defineComponent } from 'vue';

import { alert } from '@vben/common-ui';

import { CopyOutlined } from '@ant-design/icons-vue';
import { Descriptions, DescriptionsItem } from 'ant-design-vue';

import { $t } from '#/locales';
import { useCopy } from '#/utils/hooks';

export const DakuanDescription = defineComponent({
  name: 'DakuanDescription',
  props: {
    data: Object as PropType<any>,
    showBankInfo: Boolean as PropType<boolean>,
  },
  setup(props) {
    const { data: row, showBankInfo } = props;

    const { copyText } = useCopy();
    const defaultClass = 'cursor-pointer hover:underline';

    return () => (
      <Descriptions
        bordered={true}
        class={'my-6 w-full'}
        column={1}
        labelStyle={{ width: '120px' }}
        size={'small'}
      >
        {showBankInfo && (
          <DescriptionsItem label={$t('balance.payout.paymentBank')}>
            <span
              class={defaultClass}
              onClick={() => copyText(row.channelBank)}
            >
              <CopyOutlined /> {row.channelBank}
            </span>
          </DescriptionsItem>
        )}

        {row.transferWalletAddress && (
          <DescriptionsItem label={$t('balance.payout.paymentAddress')}>
            <span
              class={defaultClass}
              onClick={() => copyText(row.transferWalletAddress)}
            >
              <CopyOutlined /> {row.transferWalletAddress}
            </span>
          </DescriptionsItem>
        )}

        <DescriptionsItem label={$t('balance.payout.paymentNo')}>
          <span
            class={defaultClass}
            onClick={() => copyText(row.channelOrderId)}
          >
            <CopyOutlined /> {row.channelOrderId}
          </span>
        </DescriptionsItem>
      </Descriptions>
    );
  },
});

export function renderDakuanColumn(row: any, showBankInfo: boolean) {
  // 平台设置下使用
  if (showBankInfo && !row.channelBank) {
    return '-';
  }
  // 提现菜单下使用
  if (!row.channelOrderId) {
    return '-';
  }
  return (
    <div
      class="flex cursor-pointer flex-col gap-1 overflow-hidden"
      onClick={(e) => {
        e.stopPropagation();
        alert({
          icon: <></>,
          title: $t('balance.payout.paymentInfo'),
          content: <DakuanDescription data={row} showBankInfo={showBankInfo} />,
        });
      }}
    >
      {showBankInfo && (
        <div>
          {$t('balance.payout.paymentBank')}:
          <span class="font-semibold">{row.channelBank}</span>
        </div>
      )}
      {row.transferWalletAddress && (
        <div class={'flex items-center'}>
          {$t('balance.payout.paymentAddress')}:
          <div class="overflow-hidden text-ellipsis whitespace-nowrap font-semibold">
            {row.transferWalletAddress}
          </div>
        </div>
      )}
      <div class={'flex items-center'}>
        {$t('balance.payout.paymentNo')}:
        <div class="overflow-hidden text-ellipsis whitespace-nowrap font-semibold">
          {row.channelOrderId}
        </div>
      </div>
    </div>
  );
}
