import { h } from 'vue';

import { $t } from '@vben/locales';

import countryJson from '#/utils/country.json';

/**
 * 这里采用英文 无国际化
 */
export const countryOptions = () =>
  countryJson.map((item) => ({
    label: $t(`country.countries.${item.alpha2}`),
    value: item.alpha2,
  }));

export const countryCodeOptions = () =>
  countryJson.map((item) => ({
    label: `(${item.alpha2}) ${$t(`country.countries.${item.alpha2}`)}`,
    value: item.alpha2,
  }));

export const countryOptionsWithFlag = () =>
  countryJson.map((item) => {
    const label = $t(`country.countries.${item.alpha2}`);
    const flagCode = item.alpha2 === 'TW' ? 'CN' : item.alpha2;
    return {
      label,
      value: item.alpha2,
      labelWithFlag: h('div', { class: 'flex items-center gap-2' }, [
        h('img', {
          class: 'w-4 h-4',
          src: flagUrl(flagCode),
        }),
        h('span', {}, label),
      ]),
    };
  });

/**
 * code转国家名称
 * @param countryCode
 * @returns 国家名称
 */
export function getCountry(countryCode: string) {
  return (
    countryOptions().find((item) => item.value === countryCode)?.label ??
    countryCode
  );
}

/**
 * 国家代码转国旗url cdn图片全部为小写
 * @param countryCode 国家代码
 * @returns 国旗url
 */
export function flagUrl(countryCode: string) {
  return `https://cdn.clinkbill.com/public/assets/country-flags/${(countryCode ?? '').toLowerCase()}.svg`;
}
