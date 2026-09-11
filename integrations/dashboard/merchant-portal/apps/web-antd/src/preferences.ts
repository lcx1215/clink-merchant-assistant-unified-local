import { defineOverridesPreferences } from '@vben/preferences';

import dayjs from 'dayjs';

import defaultUserAvatar from '#/assets/user.png';

/**
 * @description 项目配置文件
 * 只需要覆盖项目中的一部分配置，不需要的配置不用覆盖，会自动使用默认配置
 * !!! 更改配置后请清空缓存，否则可能不生效
 */
export const overridesPreferences = defineOverridesPreferences({
  // overrides
  app: {
    /**
     * 不要动这里  后端路由模式
     */
    accessMode: 'backend',
    /**
     * 不需要refresh token 由后端处理
     */
    enableRefreshToken: false,
    /**
     * 这里可以设置默认头像 url链接或vite导入的图片链接
     */
    defaultAvatar: defaultUserAvatar,
    name: import.meta.env.VITE_APP_TITLE || 'Clink',
    /**
     * 登录页 center
     */
    authPageLayout: 'panel-right',
    /**
     * 不显示偏好设置
     */
    enablePreferences: false,
    /**
     * 显示水印
     */
    watermark: false,
    /**
     * 默认为english
     */
    locale: 'en-US',
  },
  footer: {
    /**
     * 不显示footer
     */
    enable: false,
  },
  tabbar: {
    /**
     * 标签tab 持久化 关闭
     */
    persist: false,
    // styleType: 'card',
    /**
     * 不需要tab
     */
    enable: true,
  },
  /**
   * 关闭面包屑
   */
  breadcrumb: {
    enable: true,
  },
  theme: {
    /**
     * 深色sidebar
     */
    semiDarkSidebar: true,
    /**
     * 保持浅色主题 不允许切换
     */
    mode: 'light',
    /**
     * 主题色
     */
    colorPrimary: 'hsl(19 100% 63%)',
    /**
     * 圆角大小 换算比例为1.6px = 0.1radius
     * 这里为6px 与antd保持一致
     */
    radius: '0.375',
    // 错误色
    colorDestructive: 'hsl(359, 100%, 65%)',
    // 成功色
    colorSuccess: 'hsl(100, 77%, 44%)',
    // 警告色
    colorWarning: 'hsl(40, 96%, 53%)',
  },
  /**
   * !!! 更改配置后请清空浏览器缓存
   * 在这里更换logo
   * source可选值：
   * 1. 本地public目录下的图片 需要加上/ 比如：/logo.png
   * 2. 网络图片链接
   * 3. vite导入的图片 import xxx from 'xxx.png'
   *
   * !!! 更改配置后请清空浏览器缓存
   */
  logo: {
    enable: true,
    source: `${import.meta.env.VITE_BASE}logo.png`,
  },
  /**
   * 不使用快捷键
   */
  shortcutKeys: {
    enable: false,
  },
  widget: {
    /**
     * 全屏 关闭
     */
    fullscreen: false,
    /**
     * 主题切换 关闭
     */
    themeToggle: false,
    /**
     * 刷新 关闭
     */
    refresh: false,
  },
  copyright: {
    companyName: 'Clink',
    companySiteLink: 'https://www.clinkpay.com',
    date: dayjs().format('YYYY'),
  },
});
