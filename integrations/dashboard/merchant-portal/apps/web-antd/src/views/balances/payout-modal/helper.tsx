/* eslint-disable @typescript-eslint/no-non-null-assertion */
import type { BankOptions } from '#/api/payout/model';

import { DictEnum } from '@vben/constants';

import { merchantBankAccountOptions } from '#/api/payout';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';

/**
 * 加载银行卡选择
 */
export async function getSetupBankOptions() {
  const resp = await merchantBankAccountOptions();
  const accountTypeOptions = getDictOptions(DictEnum.payout_account_type);
  const accountOptions = getDictOptions(
    DictEnum.merchant_settlement_account_status,
  );

  function toLabel(option: BankOptions) {
    // 简单判断是否为虚拟币，根据 accountType 或 countryCode
    const isCrypto =
      option.accountType === 'CRYPTO' ||
      option.accountType === '2' ||
      !option.countryCode;

    return (
      <div class="flex justify-between">
        <div class={'flex flex-col gap-1'}>
          <div class="flex items-center gap-2">
            {isCrypto ? (
              <div class="flex items-center gap-1">
                <span>{option.accountName}</span>
                <span class="rounded bg-gray-100 px-1 text-xs font-bold">
                  {option.networkType || 'CRYPTO'}
                </span>
              </div>
            ) : (
              <div class="flex items-center gap-2">
                <span
                  class={
                    'w-[200px] overflow-hidden text-ellipsis whitespace-nowrap'
                  }
                >
                  {option.bankName}
                </span>
                <img
                  class="size-6"
                  src={`https://cdn.clinkbill.com/public/assets/country-flags/${option.countryCode.toLowerCase()}.svg`}
                />
              </div>
            )}
            <span>{option.accountNo}</span>
          </div>
        </div>
        {option.status !== '1' && (
          <DictTag dicts={accountOptions} value={option.status} />
        )}
        {/* {option.status !== '1' && (
          <div>
            <Tag color="error">{$t('balance.unavailable')}</Tag>
          </div>
        )} */}
      </div>
    );
  }

  // 分组
  const groupedMap = new Map<string, any[]>();

  resp.forEach((item) => {
    // 默认归类到 'BANK' 或者其他，如果没有 accountType
    const type = item.accountType || 'BANK';
    if (!groupedMap.has(type)) {
      groupedMap.set(type, []);
    }

    const isCrypto =
      item.accountType === 'CRYPTO' ||
      item.accountType === '2' ||
      !item.countryCode;

    groupedMap.get(type)!.push({
      label: toLabel(item),
      value: item.merchantSettlementId,
      // 1为审核成功
      disabled: item.status !== '1',
      currency: item.currency,
      isCrypto,
    });
  });

  const options: any[] = [];
  // 优先按照字典顺序展示
  accountTypeOptions.forEach((typeOption) => {
    const key = typeOption.value as string;
    const items = groupedMap.get(key);
    if (items && items.length > 0) {
      options.push({
        label: typeOption.label,
        options: items,
      });
      groupedMap.delete(key);
    }
  });

  // 处理字典中没有定义的类型
  groupedMap.forEach((items, key) => {
    options.push({
      label: key,
      options: items,
    });
  });

  return options;
}
