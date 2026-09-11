import type { RouteRecordStringComponent } from '@vben/types';

import { $t } from '@vben/locales';

/**
 * 该文件放非后台返回的路由 比如个人中心 等需要跳转显示的页面
 */
const localRoutes: RouteRecordStringComponent[] = [
  {
    component: '/_core/profile/index',
    meta: {
      icon: 'mingcute:profile-line',
      title: $t('ui.widgets.profile'),
      hideInMenu: true,
      requireHomeRedirect: true,
      keepAlive: true,
    },
    name: 'Profile',
    path: '/profile',
  },
  {
    component: '/system/oss-config/index',
    meta: {
      activePath: '/platform/files',
      icon: 'ant-design:setting-outlined',
      title: 'oss配置',
      hideInMenu: true,
      requireHomeRedirect: true,
    },
    name: 'OssConfig',
    path: '/platform/oss-config',
  },
  {
    component: '/tool/gen/edit-gen',
    meta: {
      activePath: '/tool/gen',
      icon: 'tabler:code',
      title: '生成配置',
      hideInMenu: true,
      requireHomeRedirect: true,
    },
    name: 'GenConfig',
    path: '/code-gen/edit/:tableId',
  },
  {
    component: '/platform/role-assign/index',
    meta: {
      activePath: '/platform/role',
      icon: 'eos-icons:role-binding-outlined',
      title: '分配角色',
      hideInMenu: true,
      isRedirectPage: true,
    },
    name: 'RoleAssign',
    path: '/platform/role-assign/:roleId',
  },
  {
    component: '/customer/details',
    meta: {
      activePath: '/customers',
      title: $t('customer.detailTitle'),
      hideInMenu: true,
      isRedirectPage: true,
      keepAlive: true,
    },
    name: 'CustomerDetails',
    path: '/customers/details/:id',
  },
  {
    component: '/subscription/details',
    meta: {
      activePath: '/subscriptions',
      title: $t('subscriptions.details.title'),
      hideInMenu: true,
      isRedirectPage: true,
      keepAlive: true,
    },
    name: 'SubscriptionDetails',
    path: '/subscriptions/details/:id',
  },
  {
    component: '/transaction/details',
    meta: {
      activePath: '/transactions',
      hideInMenu: true,
      title: $t('transaction.details.title'),
      isRedirectPage: true,
      keepAlive: true,
    },
    name: 'TransactionDetails',
    path: '/transactions/details/:id',
  },
  {
    path: '/product/:id',
    name: 'ProductDetail',
    component: '/product/detail/index',
    meta: {
      title: $t('product.detail.title'),
      hideInMenu: true,
      isRedirectPage: true,
      activePath: '/products',
      keepAlive: true,
    },
  },
  // settings下面使用
  {
    path: '/settings/merchant/:id',
    name: 'MerchantSetting',
    component: '/settings/merchant/setting/index',
    meta: {
      title: $t('settings.merchant.setting.title'),
      hideInMenu: true,
      isRedirectPage: false,
      activePath: '/settings/merchant',
      keepAlive: true,
    },
  },
  // platform下面使用
  {
    path: '/platform/merchant/:id',
    name: 'PlatformMerchantSetting',
    component: '/settings/merchant/setting/index',
    meta: {
      title: $t('settings.merchant.setting.title'),
      hideInMenu: true,
      isRedirectPage: true,
      // activePath: '/platform/tenant',
      activePath: '/settings/merchant',
      authority: ['system_admin'],
      keepAlive: true,
    },
  },
  {
    path: '/platform/payout/:id',
    name: 'BalancesPayout',
    component: '/system/payout/components/details',
    meta: {
      title: '提现详情',
      hideInMenu: true,
      isRedirectPage: true,
      activePath: '/platform/payout',
      authority: ['system_admin'],
    },
  },
  {
    path: '/settings/migration/configuration/:taskId?',
    name: 'MigrationConfiguration',
    component: '/settings/migration/configuration',
    meta: {
      title: $t('settings.migration.configuration.title'),
      hideInMenu: true,
      isRedirectPage: true,
      activePath: '/settings/migration',
    },
  },
  {
    path: '/settings/tax-config',
    name: 'SettingsTaxConfig',
    component: '/settings/tax-config',
    meta: {
      title: '税务配置管理',
      hideInMenu: true,
      isRedirectPage: true,
      activePath: '/settings/tax-config',
      authority: ['system:tax_config:index'],
    },
  },
  {
    path: '/platform/tax-config',
    name: 'PlatformTaxConfig',
    component: 'system/tax-config/index',
    meta: {
      title: '税务配置管理',
      hideInMenu: true,
      isRedirectPage: true,
      activePath: '/platform/tax-config',
      authority: ['platform:tax_config:index'],
    },
  },
  {
    path: '/products/coupon/add',
    name: 'ProductsCouponAdd',
    component: '/product/coupon/coupon-page',
    meta: {
      title: $t('product.coupon.add'),
      hideInMenu: true,
      isRedirectPage: true,
      activePath: '/products',
      keepAlive: true,
      // authority: ['system_admin'],
    },
  },
  {
    path: '/products/coupon/details/:id',
    name: 'ProductsCouponDetails',
    component: '/product/coupon/details/main',
    meta: {
      title: $t('product.coupon.title'),
      hideInMenu: true,
      isRedirectPage: true,
      activePath: '/products',
      keepAlive: true,
      // authority: ['system_admin'],
    },
  },
  {
    path: '/products/coupon/promo-code/details/:id',
    name: 'ProductsPromoCodeDetails',
    component: '/product/coupon/promo-code-info/main',
    meta: {
      title: $t('product.promoCode.title'),
      hideInMenu: true,
      isRedirectPage: true,
      activePath: '/products',
      keepAlive: true,
      // authority: ['system_admin'],
      // authority: ['system_admin'],
    },
  },
];

/**
 * 这里放本地路由
 */
export const localMenuList: RouteRecordStringComponent[] = [
  {
    name: 'Analytics',
    path: '/analytics',
    // component: '/dashboard/analytics/index',
    component: '/home/index',
    meta: {
      title: 'page.home',
      icon: 'svg:home',
      // 作为主页需要刷新
      keepAlive: false,
      order: -999,
      affixTab: true,
    },
  },
  // {
  //   name: 'ImageUploadCropperTest',
  //   path: '/upload',
  //   component: '/演示使用自行删除/upload/upload-modal',
  //   meta: {
  //     title: 'upload',
  //     icon: 'svg:home',
  //   },
  // },
  ...localRoutes,
];
