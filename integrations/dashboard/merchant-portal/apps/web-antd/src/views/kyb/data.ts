import type { VbenFormSchema } from '#/adapter/form';

import { z } from '#/adapter/form';
import { $t } from '#/locales';
import { countryOptions } from '#/utils/country';

/** 地区 / 国籍可选项 key（与 i18n kyb.region.* 对应） */
const REGION_KEYS = ['CN', 'HK', 'SG', 'US', 'GB', 'JP', 'OTHER'] as const;

export function regionOptions() {
  return REGION_KEYS.map((k) => ({ label: $t(`kyb.region.${k}`), value: k }));
}

/**
 * 官网地址正则：与后端 SelfMerchantNameBo 保持一致，必须带 http:// 或 https:// 前缀。
 */
const URL_PATTERN = /^https?:\/\/.+$/;

/** 校验：官网地址 */
export function urlRule(label: string) {
  return z
    .string({ required_error: $t('ui.formRules.required', [label]) })
    .trim()
    .min(1, $t('ui.formRules.required', [label]))
    .max(255, $t('kyb.validation.urlTooLong'))
    .refine((v) => URL_PATTERN.test(v.trim()), {
      message: $t('kyb.validation.urlInvalid'),
    });
}

function phoneRule(label: string) {
  return z
    .string({ required_error: $t('ui.formRules.required', [label]) })
    .min(1, $t('ui.formRules.required', [label]))
    .refine((v) => /^[\d\s()+-]{6,}$/.test(v), {
      message: $t('kyb.validation.phoneInvalid'),
    });
}

function introRule(label: string) {
  return z
    .string({ required_error: $t('ui.formRules.required', [label]) })
    .trim()
    .min(10, $t('kyb.validation.introTooShort'));
}

/** Step 2 · 账户基础 */
export function accountBasicSchema(): VbenFormSchema[] {
  return [
    {
      // 账户显示名：注册引导阶段已设定，开户认证内只读回显
      fieldName: 'tenantName',
      label: $t('kyb.basic.tenantName'),
      component: 'Input',
      formItemClass: 'col-span-2',
      componentProps: {
        disabled: true,
        placeholder: $t('kyb.basic.tenantNamePlaceholder'),
      },
    },
    {
      fieldName: 'contactName',
      label: $t('kyb.basic.contactName'),
      component: 'Input',
      rules: 'required',
      formItemClass: 'col-span-1',
      componentProps: { placeholder: $t('kyb.basic.contactNamePlaceholder') },
    },
    {
      fieldName: 'contactPhone',
      label: $t('kyb.basic.contactPhone'),
      component: 'Input',
      rules: phoneRule($t('kyb.basic.contactPhone')),
      formItemClass: 'col-span-1',
      componentProps: { placeholder: $t('kyb.basic.contactPhonePlaceholder') },
    },
    {
      // 联系人邮箱：注册引导阶段已设定，开户认证内只读回显
      fieldName: 'contactEmail',
      label: $t('kyb.basic.contactEmail'),
      component: 'Input',
      formItemClass: 'col-span-2',
      componentProps: {
        disabled: true,
        placeholder: $t('kyb.basic.contactEmailPlaceholder'),
      },
    },
  ];
}

/** Step 3 · 企业主体 */
export function companyEntitySchema(): VbenFormSchema[] {
  return [
    {
      fieldName: 'entityName',
      label: $t('kyb.company.entityName'),
      component: 'Input',
      rules: 'required',
      formItemClass: 'col-span-2',
      componentProps: { placeholder: $t('kyb.company.entityNamePlaceholder') },
    },
    {
      fieldName: 'entityCode',
      label: $t('kyb.company.entityCode'),
      component: 'Input',
      rules: 'required',
      formItemClass: 'col-span-1',
      componentProps: { placeholder: $t('kyb.company.entityCodePlaceholder') },
    },
    {
      fieldName: 'entityTax',
      label: $t('kyb.company.entityTax'),
      component: 'Input',
      rules: 'required',
      formItemClass: 'col-span-1',
      componentProps: { placeholder: $t('kyb.company.entityTaxPlaceholder') },
    },
    {
      fieldName: 'entityRegion',
      label: $t('kyb.company.entityRegion'),
      component: 'Select',
      rules: 'selectRequired',
      formItemClass: 'col-span-1',
      componentProps: {
        options: regionOptions(),
        placeholder: $t('kyb.company.entityRegionPlaceholder'),
      },
    },
    {
      fieldName: 'entityWebsite',
      label: $t('kyb.company.entityWebsite'),
      component: 'Input',
      formItemClass: 'col-span-1',
      componentProps: {
        // 官网注册阶段设定，开户认证内只读灰显回显
        disabled: true,
        placeholder: $t('kyb.company.entityWebsitePlaceholder'),
      },
    },
    {
      fieldName: 'entityAddress',
      label: $t('kyb.company.entityAddress'),
      component: 'Input',
      rules: 'required',
      formItemClass: 'col-span-2',
      componentProps: {
        placeholder: $t('kyb.company.entityAddressPlaceholder'),
      },
    },
    {
      fieldName: 'entityIntro',
      label: $t('kyb.company.entityIntro'),
      component: 'Textarea',
      rules: introRule($t('kyb.company.entityIntro')),
      formItemClass: 'col-span-2',
      componentProps: {
        placeholder: $t('kyb.company.entityIntroPlaceholder'),
        rows: 3,
      },
    },
    {
      fieldName: 'remarks',
      label: $t('kyb.company.remarks'),
      component: 'Textarea',
      formItemClass: 'col-span-2',
      componentProps: {
        placeholder: $t('kyb.company.remarksPlaceholder'),
        rows: 2,
      },
    },
  ];
}

/** Step 3 · 个人经营信息 */
export function individualEntitySchema(): VbenFormSchema[] {
  return [
    {
      fieldName: 'individualNationality',
      label: $t('kyb.individual.nationality'),
      component: 'Select',
      rules: 'selectRequired',
      formItemClass: 'col-span-1',
      componentProps: {
        // 国籍/地区取全量 ISO 国家表，与交易页 IP 国家筛选项一致（value=alpha2）
        options: countryOptions(),
        showSearch: true,
        optionFilterProp: 'label',
        placeholder: $t('kyb.individual.nationalityPlaceholder'),
      },
    },
    {
      fieldName: 'individualResidency',
      label: $t('kyb.individual.residency'),
      component: 'Select',
      rules: 'selectRequired',
      formItemClass: 'col-span-1',
      componentProps: {
        // 居住国家/地区同样取全量 ISO 国家表，与交易页 IP 国家筛选项一致
        options: countryOptions(),
        showSearch: true,
        optionFilterProp: 'label',
        placeholder: $t('kyb.individual.residencyPlaceholder'),
      },
    },
    {
      fieldName: 'individualAddress',
      label: $t('kyb.individual.address'),
      component: 'Input',
      rules: 'required',
      formItemClass: 'col-span-2',
      componentProps: { placeholder: $t('kyb.individual.addressPlaceholder') },
    },
    {
      fieldName: 'individualWebsite',
      label: $t('kyb.individual.website'),
      component: 'Input',
      formItemClass: 'col-span-2',
      componentProps: {
        // 经营网址注册阶段设定，开户认证内只读灰显回显
        disabled: true,
        placeholder: $t('kyb.individual.websitePlaceholder'),
      },
    },
    {
      fieldName: 'individualIntro',
      label: $t('kyb.individual.intro'),
      component: 'Textarea',
      rules: introRule($t('kyb.individual.intro')),
      formItemClass: 'col-span-2',
      componentProps: {
        placeholder: $t('kyb.individual.introPlaceholder'),
        rows: 3,
      },
    },
    {
      fieldName: 'remarks',
      label: $t('kyb.company.remarks'),
      component: 'Textarea',
      formItemClass: 'col-span-2',
      componentProps: {
        placeholder: $t('kyb.company.remarksPlaceholder'),
        rows: 2,
      },
    },
  ];
}
