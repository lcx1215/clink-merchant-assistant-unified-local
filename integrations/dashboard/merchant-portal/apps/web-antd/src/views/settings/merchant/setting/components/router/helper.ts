import type {
  Condition,
  RouteStrategyInfoData,
  TrafficPercentageEntityList,
} from './api/strategy-type.d';
import type { Option } from './hook';

import { $t } from '#/locales';

import { ALL_VALUE, countryOptionsWithAll } from './common';

export interface StrategyDictOptions {
  currencyOptions: Option[];
  typeOptions: Option[];
  routeCardOptions: Option[];
}

export function getSortedTrafficList(
  data: RouteStrategyInfoData,
): TrafficPercentageEntityList[] {
  if (
    !data.trafficPercentageEntityList ||
    data.trafficPercentageEntityList.length === 0
  ) {
    return [];
  }

  return [...data.trafficPercentageEntityList].sort((a, b) => {
    return b.percentage - a.percentage;
  });
}

export function getOptionsForKey(
  key: string,
  options: StrategyDictOptions,
): Option[] {
  switch (key) {
    case 'acquirerCountryList': {
      return countryOptionsWithAll();
    }
    case 'cardTypeList': {
      return options.typeOptions;
    }
    case 'cardUsage': {
      return options.routeCardOptions;
    }
    case 'currencyList': {
      return options.currencyOptions;
    }
    case 'ipCountryList':
    case 'issuerCountryList': {
      return countryOptionsWithAll();
    }
    default: {
      return [];
    }
  }
}

export function getValueLabel(value: string, options: Option[]): string {
  if (!options || options.length === 0) {
    return value;
  }

  const option = options.find((opt) => opt.value === value);
  return option ? option.label : value;
}

export function formatCondition(
  key: string,
  value: string | string[],
  dictOptions: StrategyDictOptions,
): { key: string; operator: string; value: string } {
  let mappedKey = key;

  if (key.endsWith('List')) {
    mappedKey = key.slice(0, -4);
  }

  const options = getOptionsForKey(key, dictOptions);

  if (Array.isArray(value) && value.includes(ALL_VALUE)) {
    return {
      key: mappedKey,
      operator: $t('merchant.strategy.card.equals'),
      value: $t('merchant.strategy.card.all'),
    };
  } else if (Array.isArray(value)) {
    const formattedValues = value.map((val) => getValueLabel(val, options));
    return {
      key: mappedKey,
      operator: $t('merchant.strategy.card.in'),
      value: `[${formattedValues.join(', ')}]`,
    };
  } else {
    return {
      key: mappedKey,
      operator: ':',
      value: getValueLabel(value.toString(), options),
    };
  }
}

export function getConditionList(
  conditions: Condition,
  dictOptions: StrategyDictOptions,
): { key: string; operator: string; value: string }[] {
  const result: { key: string; operator: string; value: string }[] = [];

  if (!conditions) return result;

  for (const [key, value] of Object.entries(conditions)) {
    if (
      value &&
      (typeof value === 'string' || (Array.isArray(value) && value.length > 0))
    ) {
      result.push(formatCondition(key, value, dictOptions));
    }
  }

  return result;
}
