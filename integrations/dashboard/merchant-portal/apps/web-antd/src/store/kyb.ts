import type {
  KybAccountType,
  KybDraft,
  KybFileMeta,
} from '#/api/portal/kyb/model';

import { computed, ref } from 'vue';

import { defineStore } from 'pinia';

import { resolveScopeId } from './scope';

/** KYB 向导总步数（开户类型 / 账户基础 / 主体资料 / 文件或验证 / 确认） */
export const KYB_TOTAL_STEPS = 5;

/** 「上次位置」持久化保留的最大 scope 数（按最近使用淘汰，防 localStorage 无界增长） */
const MAX_REMEMBERED_SCOPES = 10;

function emptyDraft(): KybDraft {
  return { files: {} };
}

/**
 * KYB 开户认证草稿 store。
 *
 * 职责：
 * - 分步表单值的会话内草稿（步骤间切换不丢；以服务端草稿为权威，进入向导时回填）
 * - 按 scope（当前商户）隔离，避免多商户串号
 * - 切换开户类型时清空已上传文件，避免个人 / 企业材料交叉污染
 *
 * 持久化：不写 localStorage。草稿权威来源是服务端（saveKybDraft / getKybDraft），
 * 刷新或重进由 getKybDraft 回填；未点「暂存」的本地编辑不跨刷新保留（关闭前有二次确认）。
 */
export const useKybStore = defineStore(
  'app-kyb',
  () => {
    /** 各 scope 的草稿 */
    const draftByScope = ref<Record<string, KybDraft>>({});
    /** 当前所在步骤（1-based，会话内常驻） */
    const currentStep = ref(1);
    /**
     * 各 scope「上次离开时的位置」：步骤 + 开户分支（持久化到 localStorage）。
     * 用于「暂存后再次进入回到上次的地方」：步骤 2+ 的含义依赖分支（个人/企业第 4 步分别是身份验证/
     * 文件上传），故步骤与分支必须成对记忆、成对恢复。草稿内容本身仍以服务端为权威、不在此持久化。
     */
    const lastPositionByScope = ref<
      Record<string, { accountType?: KybAccountType; step: number }>
    >({});
    /**
     * 各 scope「本会话已在 Sumsub 弹窗内提交过身份验证」标记（持久化）。
     * 覆盖「提交关弹窗 → /guide 仍 REQUIRED」的空窗期：此期间 sumsubStatus 未推进、
     * kycApplication 尚无 applicantId，靠本标记让用户跨步骤 / 刷新仍看到「审核中」。
     * 一旦 /guide 权威态推进出 REQUIRED（含 review/verified/retry/rejected/error），即清本标记、
     * 改用 /guide 真实状态；验证出错（onError）与提交成功（resetDraft）时同样清。
     */
    const sumsubSubmittedByScope = ref<Record<string, boolean>>({});

    function scopeId() {
      return resolveScopeId();
    }

    /** 当前 scope 草稿（只读视图） */
    const draft = computed<KybDraft>(
      () => draftByScope.value[scopeId()] ?? emptyDraft(),
    );

    /** 当前开户类型 */
    const accountType = computed<KybAccountType | undefined>(
      () => draft.value.accountType,
    );

    /** 确保当前 scope 草稿存在并返回可变引用 */
    function ensureDraft(): KybDraft {
      const id = scopeId();
      let d = draftByScope.value[id];
      if (!d) {
        d = emptyDraft();
        draftByScope.value[id] = d;
      }
      return d;
    }

    /** 合并写入一批字段（每步切换时调用） */
    function patchDraft(values: Partial<KybDraft>) {
      Object.assign(ensureDraft(), values);
    }

    /**
     * 设置开户类型。
     * 切换类型时清空已上传文件，避免个人 / 企业材料交叉污染。
     */
    function setAccountType(type: KybAccountType) {
      const d = ensureDraft();
      if (d.accountType && d.accountType !== type) {
        d.files = {};
      }
      d.accountType = type;
    }

    /** 用后端回填的草稿整体替换当前 scope 草稿（向导 onMounted 调用） */
    function setDraft(draft: KybDraft) {
      draftByScope.value[scopeId()] = { files: {}, ...draft };
    }

    /** 设置 / 移除单个企业文件 */
    function setFile(requirementId: string, file?: KybFileMeta) {
      const d = ensureDraft();
      if (file) {
        d.files = { ...d.files, [requirementId]: file };
      } else {
        const { [requirementId]: _removed, ...rest } = d.files ?? {};
        d.files = rest;
      }
    }

    function setCurrentStep(step: number) {
      currentStep.value = Math.min(Math.max(step, 1), KYB_TOTAL_STEPS);
    }

    /**
     * 记忆「上次位置」（当前步骤 + 当前分支）到持久化存储，供下次进入恢复。
     * 仅在用户主动翻页（上一步 / 下一步 / 暂存）时调用——不放进 setCurrentStep，避免
     * onMounted 防闪烁的 setCurrentStep(1) 与已提交守卫的跳步把记忆冲掉。
     *
     * 持久化到 localStorage，故按「最近使用」上限淘汰：先摘除本 scope 旧条目再追加到末尾，
     * 超出 MAX_REMEMBERED_SCOPES 时丢弃最早的，避免多商户长期切换下条目无界增长。
     */
    function rememberPosition() {
      const id = scopeId();
      // 摘除本 scope 旧条目再追加到末尾，使其成为「最近使用」
      const { [id]: _prev, ...rest } = lastPositionByScope.value;
      const next = {
        ...rest,
        [id]: { step: currentStep.value, accountType: draft.value.accountType },
      };
      // 超出上限按插入顺序丢弃最早的（取末尾 MAX 个），防 localStorage 无界增长
      const entries = Object.entries(next);
      lastPositionByScope.value = Object.fromEntries(
        entries.slice(Math.max(0, entries.length - MAX_REMEMBERED_SCOPES)),
      );
    }

    /** 读取本 scope 上次离开时的位置（步骤 + 分支）；无记录返回 undefined */
    function getLastPosition() {
      return lastPositionByScope.value[scopeId()];
    }

    /** 清除本 scope 的「上次位置」记忆（提交成功 / 重置时调用） */
    function clearLastPosition() {
      const { [scopeId()]: _removed, ...rest } = lastPositionByScope.value;
      lastPositionByScope.value = rest;
    }

    /** 本 scope 是否已提交过 Sumsub 验证（空窗期「审核中」兜底用） */
    const sumsubSubmitted = computed<boolean>(
      () => sumsubSubmittedByScope.value[scopeId()] ?? false,
    );

    /** 置位 / 清除本 scope「已提交 Sumsub 验证」标记 */
    function setSumsubSubmitted(submitted: boolean) {
      sumsubSubmittedByScope.value = {
        ...sumsubSubmittedByScope.value,
        [scopeId()]: submitted,
      };
    }

    /** 重置当前 scope 草稿（提交成功后调用） */
    function resetDraft() {
      const id = scopeId();
      draftByScope.value[id] = emptyDraft();
      currentStep.value = 1;
      clearLastPosition();
      setSumsubSubmitted(false);
    }

    function $reset() {
      draftByScope.value = {};
      currentStep.value = 1;
      lastPositionByScope.value = {};
      sumsubSubmittedByScope.value = {};
    }

    return {
      $reset,
      accountType,
      clearLastPosition,
      currentStep,
      draft,
      draftByScope,
      ensureDraft,
      getLastPosition,
      patchDraft,
      rememberPosition,
      resetDraft,
      setAccountType,
      setCurrentStep,
      setDraft,
      setFile,
      setSumsubSubmitted,
      sumsubSubmitted,
    };
  },
  {
    // 草稿内容不本地持久化（以服务端 getKybDraft 为权威，进入向导回填）；
    // 持久化「上次所在步骤 + 分支」用于暂存后恢复位置，及「已提交 Sumsub 验证」标记
    // 用于跨步骤 / 刷新撑住空窗期「审核中」（/guide 权威态推进后即清）。
    persist: { pick: ['lastPositionByScope', 'sumsubSubmittedByScope'] },
  },
);
