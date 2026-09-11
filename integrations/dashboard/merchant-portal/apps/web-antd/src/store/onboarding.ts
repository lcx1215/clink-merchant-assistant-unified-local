import type {
  GuideTaskStatus,
  GuideVo,
  KybApplicationVo,
  KybStatus,
  KycApplicationVo,
  KycStatus,
  OnboardingStatus,
  TransactionMode,
} from '#/api/portal/kyb/model';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';

import { defineStore } from 'pinia';

import {
  activateOnboardingGuide,
  completeOnboardingGuide,
  completeOnboardingTours,
  effectivePersonalKycStatus,
  getOnboardingGuide,
} from '#/api/portal/kyb';

import { resolveScopeId } from './scope';

/** 上线指引总步数（开户认证 / 创建产品 / 测试支付） */
export const ONBOARDING_TOTAL = 3;

/**
 * 豁免「开户认证门禁」、始终可见「系统设置」的平台角色 roleKey：
 * 平台管理员(system_admin) / 平台开发人员(system_developer)。这类账户需跨认证状态查看
 * 任意商户的 settings，故不受 settingsLocked 限制。新增同类平台角色时在此追加 roleKey。
 */
const SETTINGS_BYPASS_ROLE_KEYS = ['system_admin', 'system_developer'];

/**
 * 引导任务状态（完全来自后端 /guide，不持久化）。
 */
interface GuideState {
  /** 企业开户（KYB）认证状态 */
  kybStatus: KybStatus;
  /** 个人开户（KYC）认证状态，与 kybStatus 并行；按当前开户分支取用 */
  kycStatus: KycStatus;
  /** Sumsub 身份验证状态（顶层，个人开户第四步徽标据此判定）；枚举同 KycStatus */
  sumsubStatus: KycStatus;
  /** 企业开户申请单（/guide kybApplication，含 kybStatus / 审核意见）；未发起时 null */
  kybApplication: KybApplicationVo | null;
  /** 个人开户申请单（/guide kycApplication，Sumsub 验证记录）；未发起时 null */
  kycApplication: KycApplicationVo | null;
  productStatus: GuideTaskStatus;
  devSetupStatus: GuideTaskStatus;
  onboardingStatus?: OnboardingStatus;
  /** 后端已完成任务数（/guide doneCount），totalCount>0 时作为完成判定的权威值 */
  doneCount: number;
  /** 后端任务总数（/guide totalCount），0 表示后端未返回、走本地回退 */
  totalCount: number;
  /** 是否开放个人开户（/guide individualKycEnabled）：true 时开户类型步骤的个人卡片可选 */
  individualKycEnabled: boolean;
  /**
   * 是否展示新手引导（/guide showGuide）：后端统一判断「邀请码注册用户 + 环境开放
   * （如 UAT 仅部分商户）」，仅 true 时展示上线指引面板与自动导览。无独立 available 字段，
   * 后端保证一定返回；/guide 返回 null 或接口报错时按 false 兜底（不展示）。
   */
  showGuide: boolean;
  /**
   * 是否已显式完成上线指引（/guide guideCompleted）：用户点击「完成」后置 true。
   * 为 true 时面板与 Quickstart 不再展示（替代原先「全部完成即自动隐藏」的会话态逻辑）。
   */
  guideCompleted: boolean;
  /**
   * 是否自动弹新手引导 Tour（/guide showTours）：true 表示首次、应自动弹侧边栏导览。
   * 完成/跳过/关闭后写回后端 false；缺失按 false 兜底（不弹）。
   */
  showTours: boolean;
  /** 是否简易开户商户；缺省 false 按普通商户，Balance 页据此切文案 */
  productionSimpleOnboarding: boolean;
  /**
   * 第二步已选交易模式（/guide transactionMode）：方向权威来源。
   * undefined = 未选择/后端未返回，done 态不高亮任何卡。
   */
  transactionMode?: TransactionMode;
  /** 是否已拉取过 /guide（用于区分「未加载」与「已确认无数据」） */
  loaded: boolean;
}

/**
 * 面板 UI 状态（仅会话内内存，刷新即重置，不写 localStorage）。
 */
interface UiState {
  /** 面板是否折叠为窄条 */
  panelCollapsed: boolean;
  /** 当前展开的手风琴任务 id */
  gsExpanded: null | string;
}

function defaultGuideState(): GuideState {
  return {
    kybStatus: 'REQUIRED',
    kycStatus: 'REQUIRED',
    sumsubStatus: 'REQUIRED',
    kybApplication: null,
    kycApplication: null,
    productStatus: 'PENDING',
    devSetupStatus: 'PENDING',
    doneCount: 0,
    totalCount: 0,
    individualKycEnabled: false,
    showGuide: false,
    guideCompleted: false,
    showTours: false,
    productionSimpleOnboarding: false,
    loaded: false,
  };
}

function defaultUiState(): UiState {
  return {
    panelCollapsed: false,
    gsExpanded: 'kyb',
  };
}

/**
 * 上线指引 / 新手引导状态 store。
 */
export const useOnboardingStore = defineStore(
  'app-onboarding',
  () => {
    /** 引导任务状态（来自 /guide） */
    const guideState = ref<GuideState>(defaultGuideState());
    /** 面板 UI 状态（会话内存） */
    const uiState = ref<UiState>(defaultUiState());
    /** /guide 上次拉取时间戳（去抖用，0 表示尚未拉取） */
    let guideFetchedAt = 0;
    /**
     * /guide 上次拉取时所属 scope（商户/租户）。TTL 去抖只在同一 scope 内生效：
     * 切商户走 refreshTab 软重挂复用本 store、不 $reset，若仅按时间去抖，3s 窗口内
     * 会返回上一个商户的 guideState（含 transactionMode 等 scope 相关字段）。故 scope
     * 变化即视为过期、强制重拉，与 balance-access-gate 的 lastLoadedId 同源。
     */
    let guideFetchedScope = '';
    /** /guide 去抖时效：此窗口内重复进入页面不再重拉（毫秒） */
    const GUIDE_TTL = 3000;
    /**
     * /guide 请求序号：切商户时多次 force 刷新会并发在飞，响应可能乱序返回。
     * 领号后仅最新一次可写回 guideState，丢弃过期结果，避免旧商户的 guide 覆盖新商户。
     */
    let guideSeq = 0;
    /**
     * 庆祝弹窗是否已展示过（持久化，全程仅弹一次，刷新不再重弹）。
     * 按 scope（当前商户）隔离，避免同一浏览器多商户共用一个标记导致
     */
    const celebrationShownByScope = ref<Record<string, boolean>>({});

    /** 当前 scope 是否已展示过庆祝弹窗 */
    const celebrationShown = computed(
      () => celebrationShownByScope.value[resolveScopeId()] ?? false,
    );

    /**
     * product 步所选价格模式（会话态，不持久化）。按 scope 隔离：与 checkoutUrl 同理，
     * 避免切商户/租户后残留上一个商户的点选。默认一次性订单。
     */
    const productPriceModeByScope = ref<
      Record<string, 'priceDataList' | 'registered'>
    >({});

    /**
     * UAT 第三步生成的测试 checkoutUrl（会话态，不持久化）。按 scope 隔离：
     * checkoutUrl 是「某商户」的真实收银台地址，绝不能跨商户复用——否则切商户后
     * 「打开测试收银台」会 window.open 上一个商户的地址。空串表示当前 scope 尚未生成。
     */
    const checkoutUrlByScope = ref<Record<string, string>>({});

    /** 引导任务状态（只读视图） */
    const guide = computed<GuideState>(() => guideState.value);
    /** 面板 UI 状态（只读视图，保留 current 命名以兼容现有组件） */
    const current = computed<UiState>(() => uiState.value);

    /** 企业开户（KYB）状态（默认 REQUIRED） */
    const kybStatus = computed<KybStatus>(() => guideState.value.kybStatus);
    /** 个人开户（KYC）业务状态（默认 REQUIRED） */
    const kycStatus = computed<KycStatus>(() => guideState.value.kycStatus);
    /** Sumsub 身份验证状态（默认 REQUIRED） */
    const sumsubStatus = computed<KycStatus>(
      () => guideState.value.sumsubStatus,
    );
    /**
     * 个人开户「有效」认证状态（合并 kycStatus + sumsubStatus，规则见
     * effectivePersonalKycStatus）。authStatus / canComplete 基于此，避免个人分支只看
     * kycStatus、把 sumsub 仍 REVIEW / 被拒误判成已通过。
     */
    const effectiveKycStatus = computed<KycStatus>(() =>
      effectivePersonalKycStatus(kycStatus.value, sumsubStatus.value),
    );
    /**
     * 上线指引「开户认证」任务的展示状态（面板 / 折叠条 / 任务列表 / 完成计数共用）。
     * 不依赖会话内 accountType（草稿 store persist:false，刷新即丢、Home 上多为 undefined，
     * 旧逻辑会把已通过的个人开户误判成企业 REQUIRED）。取 kyb / 个人有效状态（effectiveKycStatus）
     * 里「最靠前」的一个：VERIFIED ＞ REVIEW ＞ REJECTED ＞ 其它（与 applySubmittedGuard 一致）。
     * 类型为两套状态的并集（KYC 比 KYB 多 RETRY / ERROR）。
     */
    const authStatus = computed<KybStatus | KycStatus>(() => {
      const kyb = kybStatus.value;
      const kyc = effectiveKycStatus.value;
      if (kyb === 'VERIFIED' || kyc === 'VERIFIED') {
        return 'VERIFIED';
      }
      if (kyb === 'REVIEW' || kyc === 'REVIEW') {
        return 'REVIEW';
      }
      if (kyb === 'REJECTED' || kyc === 'REJECTED') {
        return 'REJECTED';
      }
      // 其余草稿态：个人侧 RETRY / ERROR 优先暴露，否则回退企业状态（默认 REQUIRED）
      return kyc === 'RETRY' || kyc === 'ERROR' ? kyc : kyb;
    });
    /** 产品创建是否完成 */
    const productDone = computed(
      () => guideState.value.productStatus === 'DONE',
    );
    /** 测试支付是否完成 */
    const devsetupDone = computed(
      () => guideState.value.devSetupStatus === 'DONE',
    );

    /** 是否开放个人开户（开户类型步骤据此放开个人卡片） */
    const individualKycEnabled = computed(
      () => guideState.value.individualKycEnabled,
    );

    /** 是否简易开户商户：Home 指引据此只显开户认证一步，Balance 页据此切文案 */
    const isSimple = computed(
      () => guideState.value.productionSimpleOnboarding,
    );

    /**
     * 第二步已选交易模式（方向真源，来自 /guide）。undefined = 未选择：
     * done 态下 product-choice 不高亮任何卡、不出完成绿框（无兜底反推）。
     */
    const transactionMode = computed<TransactionMode | undefined>(
      () => guideState.value.transactionMode,
    );
    /** 第二步接入方向是否已由后端持久化。 */
    const productModeConfirmed = computed(() => !!transactionMode.value);
    /** 产品任务已完成、但尚未选择首笔商品信息方向时，仍需用户补选。 */
    const productNeedsMode = computed(
      () => productDone.value && !productModeConfirmed.value,
    );

    /**
     * 已完成步数：优先用后端 /guide 的 doneCount（权威）；
     * 后端未返回计数（totalCount=0）时回退到本地按任务状态统计
     * （KYB VERIFIED 计 1，REVIEW/REJECTED 不计入；产品 / 测试支付各计 1）。
     *
     * 个人开户修正：后端在 kycStatus=VERIFIED 即把开户认证计入 doneCount，但个人开户须 kyc 与
     * sumsub 皆通过（authStatus 已合并 sumsubStatus）才算完成。故当后端已计该步、而 authStatus
     * 仍非 VERIFIED（sumsub 还 REVIEW 等）时扣减后端多计的这 1 步，使徽标如实显示 2/3。
     * 企业分支 kyb VERIFIED 时 authStatus 同为 VERIFIED，条件不成立、不受影响。
     */
    const completedCount = computed(() => {
      // 简易开户：上线指引只有开户认证一步，认证通过即 1/1，不依赖后端 doneCount
      if (isSimple.value) {
        return authStatus.value === 'VERIFIED' ? 1 : 0;
      }
      if (guideState.value.totalCount > 0) {
        const done = guideState.value.doneCount;
        if (
          guideState.value.kycStatus === 'VERIFIED' &&
          authStatus.value !== 'VERIFIED'
        ) {
          return Math.max(0, done - 1);
        }
        return done;
      }
      let count = 0;
      if (authStatus.value === 'VERIFIED') {
        count += 1;
      }
      if (productDone.value) {
        count += 1;
      }
      if (devsetupDone.value) {
        count += 1;
      }
      return count;
    });

    /**
     * 上线指引总步数：简易开户固定 1 步（仅开户认证）；否则以后端 /guide totalCount 为准，
     * 缺失时回退到固定 3 步。
     */
    const totalCount = computed(() => {
      if (isSimple.value) {
        return 1;
      }
      return guideState.value.totalCount > 0
        ? guideState.value.totalCount
        : ONBOARDING_TOTAL;
    });

    /**
     * 是否全部完成：后端计数满足（doneCount === totalCount）之外，再加一道前端权威闸——
     * authStatus 须为 VERIFIED。个人开户走 KYC 流程时后端在 kycStatus=VERIFIED 即把该步计入
     * doneCount，但此时 sumsubStatus 可能仍 REVIEW；authStatus 已合并 sumsubStatus，故要求其
     * VERIFIED 可避免 sumsub 未过时庆祝弹窗 / 折叠条提前进入完成态。企业分支 kyb VERIFIED 时
     * authStatus 同为 VERIFIED，不受影响。
     */
    const allCompleted = computed(
      () =>
        totalCount.value > 0 &&
        completedCount.value >= totalCount.value &&
        authStatus.value === 'VERIFIED',
    );

    /**
     * 是否可显式完成上线指引：等价于全部完成。allCompleted 已含「authStatus 为 VERIFIED」
     * （个人开户须 kyc 与 sumsub 皆通过），故此处直接复用，二者口径一致。
     */
    const canComplete = computed(() => allCompleted.value);

    /**
     * 面板是否应展示（完全由后端驱动）：
     * - showGuide：后端统一判断「邀请码注册用户 + 环境开放」，为 false 直接不展示
     * - !guideCompleted：未显式点击「完成」前持续展示（全部完成时改为展示完成按钮，
     *   点击完成写回后端后才隐藏；不再像旧逻辑那样「全部完成即自动隐藏」）
     */
    const panelVisible = computed(
      () => guideState.value.showGuide && !guideState.value.guideCompleted,
    );

    const { hasAccessByRoles } = useAccess();
    /**
     * 系统设置门禁：邀请码引导用户在「开户认证」（KYB 或 KYC+Sumsub）通过前，隐藏/拦截
     * 「系统设置」(/settings)。判定 = 非平台特权角色 && (showGuide || 简易开户) && authStatus!==VERIFIED：
     * - showGuide 仅对「邀请码注册 + 环境开放」用户为 true；非邀请码 / 接口失败时为 false。
     * - 简易开户商户（isSimple / productionSimpleOnboarding）起始 showGuide=false（进认证流程才
     *   activateGuide 翻 true），但认证未过同样须锁 settings，故并入 OR；接口失败时其亦退化 false，
     *   与 showGuide 一同「不锁」兜底，不误挡正常 / 非简易用户。
     * - authStatus 已合并 kyb 与个人 kyc&&sumsub 口径，VERIFIED 即开户通过、解锁。
     * - 平台管理员 / 平台开发人员（SETTINGS_BYPASS_ROLE_KEYS）豁免：需跨认证状态查看任意商户
     *   的 settings；角色在切换租户 / 商户时不变，故无需 reload，settings 恒可见。
     * 菜单生成期据此剔除 /settings、路由守卫据此兜底重定向。
     */
    const settingsLocked = computed(
      () =>
        !hasAccessByRoles(SETTINGS_BYPASS_ROLE_KEYS) &&
        (guideState.value.showGuide || isSimple.value) &&
        authStatus.value !== 'VERIFIED',
    );

    /**
     * 菜单生成（access.ts）那一刻 settingsLocked 的快照。菜单只在登录时生成一次并缓存，
     * 开户通过后 settingsLocked 虽变 false、菜单却不会自动恢复；BasicLayout 据此识别
     * 「生成时锁了、现在解锁了」→ 整页重载一次重建菜单。reload 后随菜单重置为 false，不再触发。
     */
    const menuLockedAtGenerate = ref(false);
    function setMenuLockedAtGenerate(locked: boolean) {
      menuLockedAtGenerate.value = locked;
    }

    /**
     * 拉取并缓存引导任务状态（以服务端 /guide 为准）。
     * - 返回数据 → 以后端 showGuide 决定是否展示（已统一邀请码用户 + 环境判断）
     * - 返回 null → showGuide 默认 false（非邀请码用户，不展示）
     * - 接口报错 → showGuide 默认 false（不展示，不抛出）
     *
     * 会话内 TTL 去抖：距上次拉取不足 GUIDE_TTL 则跳过重复请求，避免短时间内
     * 反复进入 Home / Developers / KYB 都打一次 /guide；超过窗口会自动重拉，
     * 把状态过期限制在数秒内。状态刚变更（如提交 KYB 后）须传 force: true 立即刷新。
     */
    async function refreshGuide(options?: { force?: boolean }) {
      const scope = resolveScopeId();
      if (
        !options?.force &&
        guideState.value.loaded &&
        guideFetchedScope === scope &&
        Date.now() - guideFetchedAt < GUIDE_TTL
      ) {
        return guideState.value;
      }
      // 领号：切商户并发 force 刷新时，await 回来后仅最新一次可写回，过期结果丢弃
      const seq = ++guideSeq;
      let res: GuideVo | null = null;
      try {
        res = await getOnboardingGuide();
      } catch {
        if (seq === guideSeq) {
          guideState.value = { ...defaultGuideState(), loaded: true };
          guideFetchedAt = Date.now();
          guideFetchedScope = scope;
        }
        return guideState.value;
      }
      if (seq !== guideSeq) {
        return guideState.value; // 已有更新的 refreshGuide 覆盖本次，丢弃过期结果
      }
      // TTL 时间戳与 scope 只由「真正写回数据」的最新一次推进：放在 seq 守卫之后，
      // 避免被作废的过期请求提前刷新 TTL，导致其后非 force 调用返回上一个商户的 stale guide
      guideFetchedAt = Date.now();
      guideFetchedScope = scope;
      if (!res) {
        guideState.value = { ...defaultGuideState(), loaded: true };
        return guideState.value;
      }
      guideState.value = {
        kybStatus: res.kybStatus ?? 'REQUIRED',
        kycStatus: res.kycStatus ?? 'REQUIRED',
        sumsubStatus: res.sumsubStatus ?? 'REQUIRED',
        kybApplication: res.kybApplication ?? null,
        kycApplication: res.kycApplication ?? null,
        productStatus: res.productStatus ?? 'PENDING',
        devSetupStatus: res.devSetupStatus ?? 'PENDING',
        onboardingStatus: res.onboardingStatus,
        doneCount: res.doneCount ?? 0,
        totalCount: res.totalCount ?? 0,
        individualKycEnabled: res.individualKycEnabled ?? false,
        // showGuide：后端保证返回；缺失按 false 兜底（不展示），与「第一判断点」的保守语义一致
        showGuide: res.showGuide ?? false,
        // guideCompleted：缺失按 false 兜底（按未完成展示，安全兜底，直到用户显式点击完成）
        guideCompleted: res.guideCompleted ?? false,
        // showTours：缺失按 false 兜底（不自动弹），仅后端显式 true 时首次弹导览
        showTours: res.showTours ?? false,
        productionSimpleOnboarding: res.productionSimpleOnboarding ?? false,
        // 交易模式方向真源：缺失保持 undefined（未选择），done 态不高亮任何卡
        transactionMode: res.transactionMode,
        loaded: true,
      };
      return guideState.value;
    }

    /**
     * 标记上线指引已完成（用户点击「完成」按钮时调用）。
     * 成功后乐观置位 guideCompleted=true，面板与 Quickstart 立即隐藏；失败则抛出由调用方提示。
     */
    async function completeGuide() {
      await completeOnboardingGuide({ guideCompleted: true });
      guideState.value = { ...guideState.value, guideCompleted: true };
    }

    /**
     * 激活上线指引：后端翻 showGuide=true，成功后乐观置位，home 面板即显现。
     * 仅简易开户 && 当前 showGuide=false 时由调用方触发（见 balance-access-gate.enterAuth）；
     * 失败向上抛，由调用方提示并阻止跳转。
     * 领号作废在飞的 refreshGuide：否则一个更早发起、尚未落地的 /guide（拿的是旧 showGuide=false）
     * resolve 后会盖回本次乐观置位的 true，home 面板闪隐。
     */
    async function activateGuide() {
      await activateOnboardingGuide();
      guideSeq += 1;
      guideState.value = { ...guideState.value, showGuide: true };
    }

    /**
     * 是否应自动弹新手引导 Tour：showGuide 且后端 showTours=true。
     * showGuide 已统一「邀请码注册用户 + 后端环境判断」。
     */
    const shouldShowTours = computed(
      () => guideState.value.showGuide && guideState.value.showTours,
    );

    /**
     * 标记新手引导 Tour 已展示（完成/跳过/关闭时调用）。
     * 先在会话内置 showTours=false 防止本次重弹，再写回后端（失败由调用方 try/catch 兜底，
     * 不阻塞 UX——跨会话不再弹以后端 showTours 为准）。
     */
    async function markTourShown() {
      guideState.value = { ...guideState.value, showTours: false };
      await completeOnboardingTours();
    }

    function setPanelCollapsed(collapsed: boolean) {
      uiState.value.panelCollapsed = collapsed;
    }

    function setGsExpanded(id: null | string) {
      uiState.value.gsExpanded = id;
    }

    /**
     * product 步价格模式：当前 scope 的会话选择优先；本地未选择时回落到 /guide
     * transactionMode，保证「方向已落库但产品仍 PENDING」在刷新后不会误显为临时订单。
     */
    const productPriceMode = computed<'priceDataList' | 'registered'>(() => {
      const scopedMode = productPriceModeByScope.value[resolveScopeId()];
      if (scopedMode) {
        return scopedMode;
      }
      return transactionMode.value === 'FIXED_PRODUCT'
        ? 'registered'
        : 'priceDataList';
    });
    function setProductPriceMode(mode: 'priceDataList' | 'registered') {
      productPriceModeByScope.value = {
        ...productPriceModeByScope.value,
        [resolveScopeId()]: mode,
      };
    }

    /** UAT 第三步生成的测试 checkoutUrl 实值（会话态，按 scope 隔离） */
    const checkoutUrl = computed(
      () => checkoutUrlByScope.value[resolveScopeId()] ?? '',
    );
    /** 是否已生成（派生自当前 scope 的 checkoutUrl 非空），两态按钮切换用 */
    const checkoutUrlGenerated = computed(() => !!checkoutUrl.value);
    function setCheckoutUrl(url: string) {
      checkoutUrlByScope.value = {
        ...checkoutUrlByScope.value,
        [resolveScopeId()]: url,
      };
    }

    function setCelebrationShown(shown: boolean) {
      celebrationShownByScope.value = {
        ...celebrationShownByScope.value,
        [resolveScopeId()]: shown,
      };
    }

    /** 重置引导状态（演示 / 「重新引导」用）：仅清当前 scope 的庆祝标记 */
    function resetCurrentScope() {
      // 作废在飞的 refreshGuide（同 $reset）：否则重置时若有 /guide 未落地，其响应回来
      // 命中 seq===guideSeq 会把旧后端数据盖回刚重置的 state；清 guideFetchedAt/Scope 一并防 TTL 命中
      guideSeq += 1;
      guideFetchedAt = 0;
      guideFetchedScope = '';
      guideState.value = defaultGuideState();
      uiState.value = defaultUiState();
      // 会话态改为按 scope 隔离后，重置 uiState 不再顺带清它们，显式清当前 scope
      const scope = resolveScopeId();
      const { [scope]: _pm, ...restPm } = productPriceModeByScope.value;
      productPriceModeByScope.value = restPm;
      const { [scope]: _url, ...restUrl } = checkoutUrlByScope.value;
      checkoutUrlByScope.value = restUrl;
      setCelebrationShown(false);
    }

    function $reset() {
      // 仅重置会话内 / 服务端驱动的状态。
      // celebrationShownByScope 是「庆祝弹窗全程仅弹一次」的持久化标记，退出登录时
      // resetAllStores() 会调用 $reset()，这里若清除会导致重新登录后庆祝弹窗再次弹出。
      // 与 notify store 的 $reset() 同样做法：让该标记在登出后依然保留。
      // 需要主动清除（演示 /「重新引导」）请用 resetCurrentScope()。
      // 作废在飞的 refreshGuide（对齐 balance-access-gate.$reset 的 loadSeq 处理）：登出时若仍有
      // /guide 未落地，其响应回来会命中 seq!==guideSeq 被丢弃，否则把上一账号 guide 写回已重置的
      // store，下次登录 3s TTL 内直接读到旧账号的 showGuide / 简易开户标记。清 guideFetchedAt/Scope 一并防 TTL 命中。
      guideSeq += 1;
      guideFetchedAt = 0;
      guideFetchedScope = '';
      guideState.value = defaultGuideState();
      uiState.value = defaultUiState();
      // 按 scope 隔离的会话态：登出时整表清空（不像 celebration 需跨会话保留）
      productPriceModeByScope.value = {};
      checkoutUrlByScope.value = {};
    }

    return {
      $reset,
      activateGuide,
      allCompleted,
      authStatus,
      canComplete,
      celebrationShown,
      checkoutUrl,
      checkoutUrlGenerated,
      completedCount,
      completeGuide,
      current,
      devsetupDone,
      effectiveKycStatus,
      guide,
      guideState,
      individualKycEnabled,
      isSimple,
      kybStatus,
      kycStatus,
      markTourShown,
      menuLockedAtGenerate,
      panelVisible,
      productDone,
      productModeConfirmed,
      productNeedsMode,
      productPriceMode,
      refreshGuide,
      resetCurrentScope,
      setCelebrationShown,
      setCheckoutUrl,
      setGsExpanded,
      setMenuLockedAtGenerate,
      setPanelCollapsed,
      setProductPriceMode,
      settingsLocked,
      shouldShowTours,
      sumsubStatus,
      totalCount,
      transactionMode,
    };
  },
  {
    // 仅持久化「庆祝弹窗已展示」标记（按 scope 隔离）；任务状态仍以后端 /guide 为准、不持久化
    persist: { pick: ['celebrationShownByScope'] },
  },
);
