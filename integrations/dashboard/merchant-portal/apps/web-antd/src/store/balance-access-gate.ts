import { computed, ref } from 'vue';

import { defineStore } from 'pinia';

import { merchantInfo } from '#/api/portal/merchant';
import { useMerchantStore } from '#/store/merchant';
import { useOnboardingStore } from '#/store/onboarding';

/**
 * 门禁卡片文案（*Key 为 balance.accessGate.* 下的 i18n 键）。
 * cls 决定左边框色：required 待认证(橙红) / review 审核中(橙) / rejected 未通过(红)。
 */
export interface GateCopy {
  cls: 'rejected' | 'required' | 'review';
  titleKey: string;
  descKey: string;
  actionKey: string;
}

/** 联系客服文案：simpleCopy 与普通分支 VERIFIED 共用一份，避免两处口径漂移 */
const CONTACT_SUPPORT_COPY: GateCopy = {
  cls: 'review',
  titleKey: 'balance.accessGate.contactSupport.title',
  descKey: 'balance.accessGate.contactSupport.desc',
  actionKey: 'balance.accessGate.contactSupport.action',
};

/**
 * Balance 页「开户认证门禁」store。
 * 收敛为 Pinia store（原模块级单例登出不重置，跨账号会串状态）：$reset 挂在
 * resetAllStores() 上，登出即清；index.vue 与 overview 卡片共用同一实例，判定不漂移。
 */
export const useBalanceAccessGateStore = defineStore(
  'app-balance-access-gate',
  () => {
    const onboarding = useOnboardingStore();
    const merchantStore = useMerchantStore();

    // 商户 status（merchantInfo）。'0' = 正常营业
    const merchantStatus = ref<null | string>(null);
    // 首次 load 完成前门禁不介入：否则数据未就绪时会以兜底态闪现后再消失
    const ready = ref(false);
    // 本次是否成功拿到门禁所需数据。false 时门禁一律不介入（中性态），避免网络抖动 /
    // currentMechantId 未就绪把正常商户误判成「审核中」并封提现——真正的越权仍由后端 RBAC 拦
    const loadOk = ref(false);
    // load 序号：超时/切商户/登出会有多次 load 并发在飞，仅最新一次可写回状态，丢弃过期结果
    // ($reset 也自增它作废在飞请求，防登出后旧账号数据写回)
    let loadSeq = 0;
    // 上次已就绪的商户 id：用于判定本次 load 是「同商户后台刷新」还是「换商户/首次」，
    // 由 store 自行决策静默与否，调用方（index.vue）无需再传 silent、也不用首帧防重 flag
    let lastLoadedId: string | undefined;

    /**
     * 拉取门禁所需数据（商户 status + 后端 /guide）。
     * 每次进页面/切商户/页面激活都重新拉：不做「同商户跳过」缓存——后台改 status 或
     * 认证审核结论变更后，同商户重进页面须立即反映，缓存跳过会让判定停留在旧快照。
     *
     * 静默判定：同商户且已就绪（onActivated 返回本页）→ 不重置 ready，保旧判定不闪隐、
     * 后台刷新落地后原地更新；换商户 / 首次 → 先收紧闸口（ready=false）再放行。
     */
    async function load() {
      // 一进入就领号：任何一次新 load（含下面的早退分支）都作废仍在飞行的旧请求，
      // 否则旧请求晚到会写回上一个商户的 stale 状态
      const seq = ++loadSeq;
      const id = merchantStore.currentMechantId;
      // 硬刷新直达 /balances 时 initSelected 异步填充 currentMechantId 晚于本次挂载：
      // 此时 id 未知、门禁数据未就绪，须保持收紧（ready=false）——提现按钮维持 loading 不可点，
      // 待 id 落地后由 index.vue 的 watch 重新触发 load 再放行。若此处置 ready=true，因 loadOk=false
      // 令 gateActive=false，canPayout 会短暂为 true，被门禁的简易商户能抢点提现（前端闸口方向反了）。
      if (!id) {
        if (seq === loadSeq) {
          loadOk.value = false;
          ready.value = false;
        }
        return;
      }
      // 同商户且已就绪 = 静默后台刷新，保持旧判定不动；否则（换商户 / 首次）先收紧闸口。
      // 切商户会软重挂（refreshTab）复用本 store，收紧后等新商户数据落地再放行
      const silent = ready.value && id === lastLoadedId;
      lastLoadedId = id;
      if (!silent) {
        ready.value = false;
      }
      try {
        // 请求超时由 RequestClient 全局 timeout 兜底（挂起最终 reject 落到下面 catch，
        // finally 必解除 loading），此处不再自建超时
        const status = await loadGateData(id);
        if (seq !== loadSeq) {
          return; // 已有更新的 load 覆盖本次，丢弃过期结果
        }
        merchantStatus.value = status;
        loadOk.value = true;
      } catch {
        // 网络失败 / 超时 → 中性态：不误封正常商户、不显示误导文案；下次成功加载自动恢复判定
        if (seq === loadSeq) {
          loadOk.value = false;
        }
      } finally {
        // 仅最新一次 load 负责解除 loading，避免过期请求提前把按钮点亮
        if (seq === loadSeq) {
          ready.value = true;
        }
      }
    }

    /**
     * 先刷 /guide 判定门禁是否介入；非门禁商户（既非邀请码 showGuide 也非简易开户）不再请求
     * merchantInfo——普通商户的提现按钮不必被 merchantInfo 延迟拖在关键路径上（此时 status 也
     * 用不到，gateActive=false 已短路 canPayout）。返回商户 status，非门禁时返回 null。
     */
    async function loadGateData(id: string): Promise<null | string> {
      // force：绕过 3s TTL，否则切商户时拿到的是上一个商户的 guide（showGuide / 简易开户标记）
      await onboarding.refreshGuide({ force: true });
      if (!onboarding.guide.showGuide && !onboarding.isSimple) {
        return null;
      }
      const merchant = await merchantInfo(id);
      return merchant?.status ?? null;
    }

    // 总开关：数据成功就绪 +（邀请码环境开放 showGuide 或 简易开户商户）本功能才介入。
    // 简易商户注册进入时 showGuide=false，门禁仍须生效（卡片显示 + 提现拦截），故并入 isSimple。
    const gateActive = computed(
      () =>
        ready.value &&
        loadOk.value &&
        (onboarding.guide.showGuide || onboarding.isSimple),
    );
    const statusOk = computed(() => merchantStatus.value === '0');
    const isVerified = computed(() => onboarding.authStatus === 'VERIFIED');
    // 「已放行」= 商户正常营业且开户认证通过；canPayout 与 cardVisible 共用一份，避免口径漂移
    const cleared = computed(() => statusOk.value && isVerified.value);

    // 加载完成前（ready=false）先拦：避免闸口数据未就绪时抢先点开提现
    const canPayout = computed(
      () => ready.value && (!gateActive.value || cleared.value),
    );
    const cardVisible = computed(() => gateActive.value && !cleared.value);

    // 规则2（审核中）的按钮文案按认证细分状态区分（title/desc 仍沿用 Review/Required 两套）：
    // - kyb/kyc 业务被拒：可改资料重提(resubmit)
    // - sumsub RETRY：/kyb 会回第一步重做身份验证(reverify)
    // - sumsub ERROR/REJECTED：/kyb 留在只读确认页并提示联系客服，按钮不误导成重做身份验证
    // - 其余（REQUIRED）用传入的默认按钮文案
    function resolveActionKey(status: string, fallback: string) {
      if (status === 'REJECTED') {
        if (
          onboarding.kybStatus === 'REJECTED' ||
          onboarding.kycStatus === 'REJECTED'
        ) {
          return 'balance.accessGate.action.resubmit';
        }
        return CONTACT_SUPPORT_COPY.actionKey;
      }
      if (status === 'RETRY') {
        return 'balance.accessGate.action.reverify';
      }
      if (status === 'ERROR') {
        return CONTACT_SUPPORT_COPY.actionKey;
      }
      return fallback;
    }

    // 商户被禁用 / 普通异常态（非简易专属）：一律联系客服。
    // 简易专属的 '4'仅收款按健康默认态、'5'收款审核失败按被拒态，均不在此集合、交给认证态分流。
    const SIMPLE_CONTACT_STATUSES = new Set(['1', '2', '3']);

    /**
     * 简易开户分支文案。判定顺序（与普通分支同构，只差 status 映射）：
     * 1. authStatus=VERIFIED（此处必是 status≠0，=0 已被 cardVisible 隐藏）→ 联系客服
     * 2. status ∈ 1/2/3（禁用/普通异常）→ 联系客服
     * 3. 否则 status ∈ 0/4/5，按认证态三分（口径对齐 home 上线指引第一步徽标）：
     *      - REVIEW                         → simpleReview   审核中（橙）
     *      - REJECTED/RETRY/ERROR 或 status=5 → simpleRejected 未通过（红）
     *      - REQUIRED                       → simpleRequired 待认证
     *    status='5'（收款审核失败）语义即被拒，即便 authStatus 未跟上也归「未通过」侧，不掉回待认证。
     * 按钮再由 resolveActionKey 按 REJECTED/RETRY/ERROR 细分。
     */
    function simpleCopy(): GateCopy {
      const status = onboarding.authStatus;
      if (status === 'VERIFIED') {
        return CONTACT_SUPPORT_COPY;
      }
      if (SIMPLE_CONTACT_STATUSES.has(merchantStatus.value ?? '')) {
        return CONTACT_SUPPORT_COPY;
      }
      const rejected =
        status === 'REJECTED' ||
        status === 'RETRY' ||
        status === 'ERROR' ||
        merchantStatus.value === '5';
      let cls: GateCopy['cls'];
      let variant: string;
      if (rejected) {
        cls = 'rejected';
        variant = 'Rejected';
      } else if (status === 'REVIEW') {
        cls = 'review';
        variant = 'Review';
      } else {
        cls = 'required';
        variant = 'Required';
      }
      const base = `balance.accessGate.simple${variant}`;
      return {
        cls,
        titleKey: `${base}.title`,
        descKey: `${base}.desc`,
        actionKey: resolveActionKey(status, `${base}.action`),
      };
    }

    /**
     * 进入开户认证前置：简易开户 && 认证未通过 && showGuide 尚未开启时先翻 showGuide（让 home 指引显现），
     * 已开启（含普通商户 showGuide=true）直接 resolve、不打接口。
     * 排除 VERIFIED：已开户完成但 status≠0 时卡片是「联系客服 / 查看提交资料」态，此按钮纯信息导航，
     * 不应给已完成商户凭空翻 showGuide=true、把 home 上线指引面板重新翻出来。
     * 失败向上抛，由调用方提示「请重新尝试」并阻止跳转。
     */
    async function enterAuth() {
      if (
        onboarding.isSimple &&
        !isVerified.value &&
        !onboarding.guide.showGuide
      ) {
        await onboarding.activateGuide();
      }
    }

    // 普通商户分支：判定优先级严格对齐 balance-access-gate-logic.md
    // 先判 VERIFIED（规则3/4），再判未认证（规则1/2）；status≠0 不再抢先塌缩成联系客服
    const copy = computed<GateCopy>(() => {
      if (onboarding.isSimple) {
        return simpleCopy();
      }
      const status = onboarding.authStatus;
      // 规则3：含 VERIFIED 且 status≠0（VERIFIED+status=0 已被 cardVisible 隐藏，走不到此）
      if (status === 'VERIFIED') {
        return CONTACT_SUPPORT_COPY;
      }
      // 被拒（REJECTED/RETRY/ERROR）单列：仅标题改用 normalRejected，描述沿用 normalReview，
      // 边框转红；按钮仍由 resolveActionKey 按 REJECTED/RETRY/ERROR 细分。避免塌缩进 Review
      // 显示「审核中，通过后自动开放」误导已被拒用户。
      const rejected =
        status === 'REJECTED' || status === 'RETRY' || status === 'ERROR';
      if (rejected) {
        return {
          cls: 'rejected',
          titleKey: 'balance.accessGate.normalRejected.title',
          descKey: 'balance.accessGate.normalReview.desc',
          actionKey: resolveActionKey(
            status,
            'balance.accessGate.normalReview.action',
          ),
        };
      }
      // 规则1/2：未认证。REQUIRED→规则1；进行中（REVIEW）→规则2
      const inProgress = status !== 'REQUIRED';
      const variant = inProgress ? 'Review' : 'Required';
      const base = `balance.accessGate.normal${variant}`;
      return {
        cls: inProgress ? 'review' : 'required',
        titleKey: `${base}.title`,
        descKey: `${base}.desc`,
        actionKey: resolveActionKey(status, `${base}.action`),
      };
    });

    // 登出 resetAllStores() 会遍历调 $reset()：setup 风格 store 须自行复位，否则默认抛错，
    // 且模块级 ref 会跨账号残留（原实现的 B 类 bug 根因）。
    // 自增 loadSeq 作废在飞请求：登出时若仍有 load 未落地，其 resolve 后 seq!==loadSeq 命中、
    // 丢弃结果，否则会把上一个账号的 status/loadOk 写回已重置的 store。
    function $reset() {
      loadSeq += 1;
      lastLoadedId = undefined;
      merchantStatus.value = null;
      ready.value = false;
      loadOk.value = false;
    }

    return {
      $reset,
      canPayout,
      cardVisible,
      copy,
      enterAuth,
      load,
      ready,
    };
  },
);
