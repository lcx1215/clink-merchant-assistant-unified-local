import { h } from 'vue';

import { $t } from '#/locales';
import { countryOptionsWithFlag } from '#/utils/country';

export const ALL_VALUE = 'ALL';

export const allOption = {
  label: 'ALL',
  value: ALL_VALUE,
  labelWithFlag: h('span', {}, 'ALL'),
};

const sort = ['US', 'GB', 'JP', 'AU', 'CA', 'CN', 'HK', 'SA', 'KR', 'AE'];

export function countryOptionsWithAll() {
  // 排序 按sort里的value优先排序
  const sortedCountryOptions = countryOptionsWithFlag().sort((a, b) => {
    const aIndex = sort.indexOf(a.value);
    const bIndex = sort.indexOf(b.value);
    // 如果aIndex是-1 说明a不在sort里 排到后面
    if (aIndex === -1) {
      return 1;
    }
    // 如果bIndex是-1 说明b不在sort里 排到后面
    if (bIndex === -1) {
      return -1;
    }
    return aIndex - bIndex;
  });
  return [
    {
      label: 'ALL',
      value: ALL_VALUE,
      labelWithFlag: h('span', { class: 'flex items-center gap-1' }, [
        h('span', { class: 'icon-[tabler--world]' }),
        h('span', {}, $t('merchant.strategy.global')),
      ]),
    },
    ...sortedCountryOptions,
  ];
}
