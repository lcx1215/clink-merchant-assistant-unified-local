import { cn } from '@vben/utils';

import CardImage from '#/assets/card-white/card.svg';
import { getPaymentType } from '#/utils/payment-type';
import { fallbackImageBase64 } from '#/views/system/oss/data';

import { countryOptionsWithAll } from '../router/common';

function paymentTypeImageSrc(paymentMethodType: string) {
  if (paymentMethodType === 'CARD') {
    return CardImage;
  }
  return getPaymentType(paymentMethodType)?.img ?? fallbackImageBase64;
}

export function renderPaymentMethod(
  paymentMethod: string,
  paymentMethodOptions: { label: string; value: number | string }[],
) {
  const data = paymentMethodOptions.find(
    (type) => type.value === paymentMethod,
  );
  const temp = {
    src: paymentTypeImageSrc(paymentMethod),
    name: data?.label || paymentMethod,
  };
  return (
    <div class="flex items-center gap-2" key={temp.name}>
      <img
        alt={temp.name}
        class="h-6 w-6 object-contain"
        key={temp.src}
        src={temp.src}
      />
      <span>{temp.name}</span>
    </div>
  );
}

export function renderCountry(countryCodeList: string[]) {
  // 根据countryCodeList 渲染国家列表
  const countryOptions = countryOptionsWithAll().filter((item) =>
    countryCodeList.includes(item.value),
  );

  return (
    <div class={'flex flex-wrap gap-2'}>
      {countryOptions.map((item) => (
        <div
          class={cn(
            'inline-block rounded-md border',
            'border-solid text-xs font-medium',
            'px-2 py-1',
          )}
          key={item.value}
        >
          {item.labelWithFlag ?? item.label}
        </div>
      ))}
    </div>
  );
}
