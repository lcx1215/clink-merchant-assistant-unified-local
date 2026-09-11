/**
 * 新手引导 Tour 步骤配置（复刻原型 ClinkBill_新手引导原型_v10a）。
 *
 * 锚定策略（见 use-tour.ts resolveTargets）：
 * - leaf  ：叶子菜单，优先按完整路由 path 相等匹配（hrefToPath 归一化），失败回退标题文本匹配 titleKey。
 * - multi ：多个叶子菜单合并高亮（union rect），paths 各自精确匹配后求并集。
 * - group ：可展开的父级分组（SubMenu 表头无 href），按标题文本匹配 titleKey 定位表头。
 * - panel ：锚定 Home 上线指引面板（第 6 步「未完成上线指引」分支用）。
 * - finish：完成弹窗，无锚定。
 *
 * 文案走 i18n：`tour.steps.<id>.subtitle` / `tour.steps.<id>.body`（标题拼为「菜单名 · subtitle」，
 * 菜单名取 titleKey(menu.json) 或 tour.steps.<id>.menu，见 use-tour.ts tipTitle 与 locales/.../tour.json）。
 *
 * ⚠️ 路径校准：除 Home 外菜单均后端下发，path 为基于 activePath/locale 的最佳推断。
 *    start 时会轮询等菜单渲染（~2s）再精确匹配；Phase0 真机核对后如有出入只改此处 path/titleKey 即可，
 *    仍解析失败的步骤会被静默跳过（进度 N 不变，表现为「跳号」）。
 */
export type TourTargetType = 'finish' | 'group' | 'leaf' | 'multi' | 'panel';

export interface TourStep {
  /** 唯一 id，同时作为 i18n 文案 key：tour.steps.<id> */
  id: string;
  targetType: TourTargetType;
  /** leaf：菜单路由 path，按完整路径相等匹配（hrefToPath 归一化后比较） */
  path?: string;
  /** multi：多个叶子菜单 path */
  paths?: string[];
  /** leaf 回退 / group：菜单标题 i18n key（如 menu.dataInsights.root），按可见文本匹配 */
  titleKey?: string;
  /** 气泡相对锚点的方位 */
  side?: 'bottom' | 'left' | 'right' | 'top';
  /** 聚光灯内边距 */
  padding?: number;
  /** 第 6 步条件分支标记：上线指引未完成时切 panel 提示 */
  conditional?: 'settings';
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'dataInsights',
    targetType: 'group',
    titleKey: 'menu.dataInsights.root',
    side: 'right',
    padding: 2,
  },
  {
    id: 'transactions',
    targetType: 'leaf',
    path: '/transactions',
    titleKey: 'menu.transactions',
    side: 'right',
    padding: 2,
  },
  {
    id: 'balances',
    targetType: 'leaf',
    path: '/balances',
    titleKey: 'menu.balances',
    side: 'right',
    padding: 2,
  },
  {
    id: 'catalog',
    targetType: 'multi',
    paths: ['/customers', '/subscriptions', '/products'],
    side: 'right',
    padding: 2,
  },
  {
    id: 'developers',
    targetType: 'leaf',
    path: '/developers',
    titleKey: 'menu.developers',
    side: 'right',
    padding: 2,
  },
  {
    id: 'settings',
    targetType: 'group',
    titleKey: 'menu.settings.root',
    side: 'right',
    padding: 2,
    // 未完成上线指引时 Settings 菜单隐藏（settingsLocked），切 panel 提示
    conditional: 'settings',
  },
  { id: 'finish', targetType: 'finish' },
];
