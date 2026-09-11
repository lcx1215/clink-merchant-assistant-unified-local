<script setup lang="ts">
import type { KybAccountType } from '#/api/portal/kyb/model';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';

import { DictEnum } from '@vben/constants';
import { useUserStore } from '@vben/stores';

import { Button, message, Modal, Spin, Steps } from 'ant-design-vue';

import {
  draftToBo,
  draftToKycBo,
  getKybDraft,
  getKycDraft,
  kycVoToDraft,
  saveKybDraft,
  saveKycDraft,
  submitKyb,
  submitKyc,
  voToDraft,
} from '#/api/portal/kyb';
import { $t } from '#/locales';
import { useAuthStore } from '#/store';
import { KYB_TOTAL_STEPS, useKybStore } from '#/store/kyb';
import { useMerchantStore } from '#/store/merchant';
import { useOnboardingStore } from '#/store/onboarding';
import { resolveScopeId } from '#/store/scope';
import { useTenantAndMerchantToggleStore } from '#/store/toggle';
import { getDictOptions } from '#/utils/dict';

import AccountBasic from './steps/account-basic.vue';
import AccountType from './steps/account-type.vue';
import ConfirmSubmit from './steps/confirm-submit.vue';
import EntityInfo from './steps/entity-info.vue';
import UploadOrVerify from './steps/upload-or-verify.vue';

/** 步骤组件统一契约 */
interface StepInstance {
  collect?: () => Promise<void> | void;
  validate?: () => boolean | Promise<boolean>;
}

const router = useRouter();
const kyb = useKybStore();
const onboarding = useOnboardingStore();
const merchantStore = useMerchantStore();
const userStore = useUserStore();
const authStore = useAuthStore();
const tenantAndMerchantToggleStore = useTenantAndMerchantToggleStore();

const STEP_COMPONENTS = [
  AccountType,
  AccountBasic,
  EntityInfo,
  // 步骤顺序：文件上传 / 身份验证（4）→ 确认（5）。签约配置步骤已移除，默认香港主体 + 全托管。
  UploadOrVerify,
  ConfirmSubmit,
];

/** 身份验证步（个人开户第 4 步）下标，随 STEP_COMPONENTS 顺序派生，避免散落魔法数 */
const VERIFY_STEP = STEP_COMPONENTS.indexOf(UploadOrVerify) + 1;

const stepRef = ref<StepInstance>();
const submitting = ref(false);
const loading = ref(true);

/**
 * 联系人 + 备注的分支数据源，两套并存：企业取 /kyb/draft、个人取 /kyc/draft（extra）。
 * remarks 两分支共用同一 fieldName，必须隔离否则串号。
 */
type BranchFields = {
  contactName?: string;
  contactPhone?: string;
  remarks?: string;
};
const companyBranch = ref<BranchFields>({});
const personalBranch = ref<BranchFields>({});

/** 按当前开户分支返回联系人 / 签约数据源 */
function fieldsForBranch(): BranchFields {
  return kyb.accountType === 'personal'
    ? personalBranch.value
    : companyBranch.value;
}

/** 回填后的草稿基线快照（归一化 JSON），与当前草稿对比判断是否有未暂存编辑。 */
const draftBaseline = ref('');

/**
 * 归一化草稿供「是否改动」对比：剔除空值、按 key 排序后序列化，
 * 避免未填字段补空值 / key 顺序变化被误判为「已修改」。
 */
function normalizeDraft(draft: Record<string, any>): string {
  const clean: Record<string, any> = {};
  Object.keys(draft)
    .sort()
    .forEach((key) => {
      const value = draft[key];
      if (value === undefined || value === null || value === '') {
        return;
      }
      clean[key] = value;
    });
  // 递归按 key 排序：避免嵌套对象（如 files）key 顺序不同被误判为「已修改」
  return JSON.stringify(clean, (_k, v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return v;
    }
    const sorted: Record<string, any> = {};
    Object.keys(v)
      .sort()
      .forEach((k) => {
        sorted[k] = v[k];
      });
    return sorted;
  });
}

/** 只读模式：已提交（REVIEW / VERIFIED）后再进入，仅展示资料不可编辑 */
const readonly = ref(false);
/** 只读提示文案（区分审核中 / 已通过） */
const readonlyTip = ref('');

/** 审核被拒（REJECTED）：可改原资料重新提交，顶部展示被拒提示 */
const rejected = ref(false);
/** 被拒提示文案（含审核意见 reviewRemark） */
const rejectedTip = ref('');

/**
 * 该分支草稿是否有可恢复的用户录入内容：草稿被重置后只剩注册默认值，
 * 此时不应把用户恢复到空数据的靠后步骤。
 */
function hasResumableDraftContent(type: KybAccountType): boolean {
  const d = kyb.draft;
  if (type === 'personal') {
    const p = personalBranch.value;
    return Boolean(
      p.contactName ||
      p.contactPhone ||
      p.remarks ||
      d.individualNationality ||
      d.individualResidency ||
      d.individualAddress ||
      d.individualIntro,
    );
  }
  const c = companyBranch.value;
  return Boolean(
    c.contactName ||
    c.contactPhone ||
    c.remarks ||
    d.entityName ||
    d.entityCode ||
    d.entityTax ||
    d.entityRegion ||
    d.entityAddress ||
    d.entityIntro ||
    Object.keys(d.files ?? {}).length > 0,
  );
}

/**
 * 「使用测试数据填充」回调：填充直接写 draft、绕过表单输入，切分支的 watch 用 branch 快照
 * 覆盖 draft 时会丢掉这些值 / 漏到另一分支。故填充后把当前分支联系人 / 备注回存进对应快照，
 * 维持「draft 与 branch 快照一致」不变式（等同 watch 中切走前的 outgoing 回存）。
 */
function onBranchFilled() {
  const target =
    kyb.accountType === 'personal' ? personalBranch : companyBranch;
  target.value = {
    contactName: kyb.draft.contactName,
    contactPhone: kyb.draft.contactPhone,
    remarks: kyb.draft.remarks,
  };
}

/** 把当前分支的联系人 / 备注数据源同步进草稿（loading 期间 watch 跳过，故手动调用） */
function syncBranchFields() {
  const src = fieldsForBranch();
  kyb.patchDraft({
    contactName: src.contactName,
    contactPhone: src.contactPhone,
    remarks: src.remarks,
  });
}

/** 已确保过后端草稿记录的「scope:分支」集合，避免反复切换分支重复 PUT */
const ensuredDraftKeys = new Set<string>();

/**
 * 首次选定分支且后端无草稿时建占位记录（个人→/kyc、企业→/kyb），按 scope 隔离幂等 PUT。
 * 用 kyb.draft 打包（accountType 已为所选分支），避免企业字段串进个人 KYC extra。
 */
function ensureDraftRecord(type: KybAccountType) {
  const key = `${resolveScopeId()}:${type}`;
  if (ensuredDraftKeys.has(key)) {
    return;
  }
  if (type === 'personal') {
    // 纯企业 / 未开通 KYC 的租户不建个人草稿；后端已有申请单也不重复建
    if (!onboarding.individualKycEnabled || onboarding.guide.kycApplication) {
      return;
    }
    ensuredDraftKeys.add(key); // 发起前占位，防并发双发
    saveKycDraft(draftToKycBo(kyb.draft)).catch((error) => {
      ensuredDraftKeys.delete(key); // 失败移除，下次切回可重试
      console.error('KYB: 首次创建个人开户草稿失败', error);
    });
    return;
  }
  // 企业分支：仅当后端无 KYB 申请单时建占位
  if (onboarding.guide.kybApplication) {
    return;
  }
  ensuredDraftKeys.add(key);
  saveKybDraft(draftToBo(kyb.draft)).catch((error) => {
    ensuredDraftKeys.delete(key);
    console.error('KYB: 首次创建企业开户草稿失败', error);
  });
}

/** 进入只读模式（已提交 REVIEW / 已通过 VERIFIED）：停在确认页，不可编辑 */
function enterReadonly(status: 'REVIEW' | 'VERIFIED') {
  rejected.value = false; // 与被拒 / 验证重试模式严格互斥
  readonly.value = true;
  readonlyTip.value =
    status === 'VERIFIED'
      ? $t('kyb.readonly.verified')
      : $t('kyb.readonly.review');
  kyb.setCurrentStep(KYB_TOTAL_STEPS);
}

/** 进入被拒模式（REJECTED）：保留资料从第一步重新编辑提交 */
function enterRejected(remark?: string) {
  readonly.value = false; // 与只读模式严格互斥
  rejected.value = true;
  rejectedTip.value = remark
    ? $t('kyb.rejected.tipWithRemark', { remark })
    : $t('kyb.rejected.tip');
  kyb.setCurrentStep(1);
}

/** 进入「身份验证需重做」模式（个人 kyc 审核中 / 通过，但 sumsub=RETRY）：复用被拒红框、专属文案，回第一步 */
function enterVerifyRetry() {
  readonly.value = false;
  rejected.value = true;
  rejectedTip.value = $t('kyb.verifyRetry.tip');
  kyb.setCurrentStep(1);
}

/**
 * 已提交保护：按 /guide 状态切分支进入只读 / 被拒。企业按 kybStatus、个人按 kycStatus，
 * sumsub 仅在个人审核中 / 通过时细分（RETRY 回第一步，否则只读）。
 */
function applySubmittedGuard() {
  const kybStatus = onboarding.kybStatus;
  const kycStatus = onboarding.kycStatus;
  const sumsubStatus = onboarding.sumsubStatus;
  // 企业已提交 / 已通过 → 企业只读确认页
  if (kybStatus === 'REVIEW' || kybStatus === 'VERIFIED') {
    enterReadonly(kybStatus);
    return;
  }
  // 企业被拒 → 保留企业资料从第一步重编辑
  if (kybStatus === 'REJECTED') {
    enterRejected(onboarding.guide.kybApplication?.reviewRemark);
    return;
  }
  // 个人被拒（优先于身份验证态）→ 回第一步重编辑
  if (kycStatus === 'REJECTED') {
    // patchDraft 而非 setAccountType：后者清 draft.files 会抹掉回填的企业文件、污染基线
    kyb.patchDraft({ accountType: 'personal' });
    syncBranchFields();
    enterRejected(onboarding.guide.kycApplication?.reviewRemark);
    return;
  }
  // 个人已提交 / 已通过 → 据 sumsub 细分：RETRY 回第一步重做；ERROR/REJECTED 留只读，
  // 由确认页提示「联系客服」（后端核实后置 kyc=REJECTED 再走被拒回第一步）
  if (kycStatus === 'REVIEW' || kycStatus === 'VERIFIED') {
    kyb.patchDraft({ accountType: 'personal' });
    syncBranchFields();
    if (sumsubStatus === 'RETRY') {
      enterVerifyRetry();
    } else {
      enterReadonly(kycStatus);
    }
  }
}

onMounted(async () => {
  // currentStep 在 store 常驻，须在 await 前同步复位到第 1 步，避免残留旧步骤闪烁。
  kyb.setCurrentStep(1);

  // 预热选项缓存，避免走到对应步骤时「先显 code 后变标签」的闪烁
  getDictOptions(DictEnum.company_files_type);
  // Sumsub 证件类型走字典，预热避免第 4 步 / 确认页标签闪烁
  getDictOptions(DictEnum.sumsub_id_doc_type);

  // 刷新 / 直达 /kyb 时 merchant store 未初始化，须先补拉以设好商户 scope（草稿按商户隔离）。
  if (!merchantStore.currentMerchant) {
    try {
      await tenantAndMerchantToggleStore.initSelected();
    } catch (error) {
      console.error('KYB: 初始化租户/商户信息失败', error);
    }
  }

  // 个人开户状态（kycStatus）用于已提交保护判定，先确保引导数据已就绪
  await onboarding.refreshGuide();

  // 邮箱兜底来源：注册邮箱存于 userInfo.email，刷新 / 直达 /kyb 时未初始化须补拉，
  // 否则后端草稿未回显 contactEmail 的邀请码注册用户会全程拿不到邮箱、卡在确认页无法提交。
  if (!userStore.userInfo?.email) {
    try {
      await authStore.fetchUserInfo();
    } catch (error) {
      console.error('KYB: 获取用户信息失败', error);
    }
  }

  // 暂存后再进入：捕获上次离开的步骤 + 分支，供下方「可编辑草稿」场景恢复。
  const lastPosition = kyb.getLastPosition();

  // individualKycEnabled（/guide）：决定是否调 /kyc/draft 的 GET / PUT。
  const kycEnabled = onboarding.individualKycEnabled;

  // 预落库（guide → PUT → GET）：后端尚无申请单时先 PUT，触发后端按注册数据建草稿并回填
  // tenantName / merchantName / contactEmail / website，供下方 GET 直读。
  // 仅在无申请单时 PUT：刷新时 kyb.draft 为空，无条件 PUT 会用空草稿覆盖已暂存 / 已提交数据。
  // PUT 过的分支记入 ensuredDraftKeys，避免后续切分支重复 PUT。
  const scopeKeyPrefix = resolveScopeId();
  const needPutKyb = !onboarding.guide.kybApplication;
  const needPutKyc = kycEnabled && !onboarding.guide.kycApplication;
  // 预落库 KYB 是否失败：失败时下方 GET 拿不到回显字段，据此决定是否补 PUT 兜底
  let kybPutFailed = false;
  try {
    await Promise.all([
      needPutKyb ? saveKybDraft(draftToBo(kyb.draft)) : Promise.resolve(null),
      needPutKyc
        ? saveKycDraft(draftToKycBo(kyb.draft)).catch((error) => {
            console.error(
              'KYB: 预落库 KYC 草稿失败（降级，由下方 GET 兜底）',
              error,
            );
            return null;
          })
        : Promise.resolve(null),
    ]);
    if (needPutKyb) {
      ensuredDraftKeys.add(`${scopeKeyPrefix}:company`);
    }
    if (needPutKyc) {
      ensuredDraftKeys.add(`${scopeKeyPrefix}:personal`);
    }
  } catch (error) {
    // KYB 预落库失败不阻断：下方 GET 仍按服务端默认对象回填，仅 contactEmail 可能暂为空
    kybPutFailed = true;
    console.error('KYB: 预落库 KYB 草稿失败（降级，由下方 GET 兜底）', error);
  }
  try {
    // KYB 是主路径，失败则整体回填失败。KYC 仅在 individualKycEnabled 时拉取。
    // 已提交保护取自 /guide，与 kycVo 无关；kycVo 仅用于个人分支字段回填。
    let [kybVo, kycVo] = await Promise.all([
      getKybDraft(),
      kycEnabled
        ? getKycDraft().catch((error) => {
            console.error('KYB: 获取 KYC 草稿失败（降级为空）', error);
            return null;
          })
        : Promise.resolve(null),
    ]);
    // 预落库 PUT 失败时后端未建草稿，GET 的只读回显字段（商户名 / 邮箱 / 官网）为空；
    // 仅在 PUT 确实失败时补一次 PUT + GET 兜底（成功但本就无名不重复发），仍空则留空不阻断。
    if (needPutKyb && kybPutFailed && !kybVo.merchantName) {
      try {
        await saveKybDraft(draftToBo(kyb.draft));
        kybVo = await getKybDraft();
      } catch (error) {
        console.error('KYB: 只读字段为空，补建草稿兜底失败', error);
      }
    }
    const draft = voToDraft(kybVo);
    // 个人业务字段从 KYC extra 回填，合并进同一草稿
    const kycFields = kycVoToDraft(kycVo);
    draft.individualNationality = kycFields.individualNationality;
    draft.individualResidency = kycFields.individualResidency;
    draft.individualAddress = kycFields.individualAddress;
    draft.individualWebsite = kycFields.individualWebsite;
    draft.individualIntro = kycFields.individualIntro;
    // 始终默认企业分支、从第一步重新选择：不再用已存草稿的 accountType 预选分支
    draft.accountType = 'company';

    // tenantName / merchantName / contactEmail / 官网由 PUT 预落库后从草稿响应直读（上方已补兜底）。
    // 邮箱再兜底：邀请码注册用户后端草稿可能未回显 contactEmail，回退到商户记录 / 登录邮箱
    // （即注册邮箱），避免账户基础步与确认页邮箱为空、确认页无法提交。
    if (!draft.contactEmail) {
      draft.contactEmail =
        merchantStore.currentMerchant?.contactEmail ||
        userStore.userInfo?.email;
    }

    // 两分支数据源按 BranchFields 隔离：企业取 kybVo，个人取 kycFields
    companyBranch.value = {
      contactName: kybVo.contactName,
      contactPhone: kybVo.contactPhone,
      remarks: kybVo.remarks,
    };
    personalBranch.value = {
      contactName: kycFields.contactName,
      contactPhone: kycFields.contactPhone,
      remarks: kycFields.remarks,
    };
    // 默认企业分支：联系人 / 备注取企业数据源（voToDraft 已按 kybVo 填好，此处保持一致）
    draft.contactName = companyBranch.value.contactName;
    draft.contactPhone = companyBranch.value.contactPhone;
    draft.remarks = companyBranch.value.remarks;

    kyb.setDraft(draft);

    applySubmittedGuard();
    // 仅「可编辑草稿」时恢复上次位置：步骤含义依赖分支，故步骤 + 分支一起恢复。
    if (
      !readonly.value &&
      !rejected.value &&
      lastPosition &&
      lastPosition.step > 1
    ) {
      // 仅当该分支草稿确有可恢复内容才恢复，否则清记录从第 1 步开始。
      if (
        lastPosition.accountType &&
        hasResumableDraftContent(lastPosition.accountType)
      ) {
        kyb.patchDraft({ accountType: lastPosition.accountType });
        syncBranchFields();
        kyb.setCurrentStep(lastPosition.step);
      } else {
        kyb.clearLastPosition();
      }
    }
    // 记录回填后的基线，作为「是否有未暂存编辑」的对比基准
    draftBaseline.value = normalizeDraft(kyb.draft);
  } finally {
    await nextTick();
    loading.value = false;
  }
});

/**
 * 分支切换时联系人 / 备注切到对应数据源并刷新基线。
 * loading 期间跳过，避免基线被初始回填中间态污染。
 */
watch(
  () => kyb.accountType,
  (newType, oldType) => {
    if (loading.value) {
      return;
    }
    // 切走前回存当前分支的联系人 / 备注，否则切回时会被冻结快照覆盖、丢失编辑。
    if (oldType) {
      const outgoing = oldType === 'personal' ? personalBranch : companyBranch;
      outgoing.value = {
        contactName: kyb.draft.contactName,
        contactPhone: kyb.draft.contactPhone,
        remarks: kyb.draft.remarks,
      };
    }
    syncBranchFields();
    draftBaseline.value = normalizeDraft(kyb.draft);
    // 选定分支后建占位草稿（仅首次）。loading 期间已 return，回填阶段不会误触发。
    if (newType) {
      ensureDraftRecord(newType);
    }
  },
);

const currentStep = computed(() => kyb.currentStep);
const isFirst = computed(() => currentStep.value <= 1);
const isLast = computed(() => currentStep.value >= KYB_TOTAL_STEPS);
const currentComponent = computed(() => STEP_COMPONENTS[currentStep.value - 1]);

/** 个人开户须 Sumsub 已通过（VERIFIED）才允许提交。 */
const submitBlocked = computed(
  () =>
    kyb.accountType === 'personal' && onboarding.sumsubStatus !== 'VERIFIED',
);

/** 个人开户第 4 步须 Sumsub 已通过（VERIFIED）才放行下一步。 */
const verifyNextBlocked = computed(
  () =>
    kyb.accountType === 'personal' &&
    currentStep.value === VERIFY_STEP &&
    onboarding.sumsubStatus !== 'VERIFIED',
);

const stepItems = computed(() => {
  const isIndividual = kyb.accountType === 'personal';
  return [
    { title: $t('kyb.steps.accountType') },
    { title: $t('kyb.steps.accountBasic') },
    {
      title: isIndividual
        ? $t('kyb.steps.subjectIndividual')
        : $t('kyb.steps.subjectCompany'),
    },
    {
      title: isIndividual ? $t('kyb.steps.verify') : $t('kyb.steps.files'),
    },
    { title: $t('kyb.steps.confirm') },
  ];
});

/** 顶部 Steps 自适应：一行放不下时切垂直标签。stepsWrap 为 ResizeObserver 测量容器。 */
const stepsWrap = ref<HTMLElement>();
const stepsVertical = ref(false);
// 水平排版放不下时记录其所需宽度，容器回宽到该值再切回水平，做迟滞避免临界点反复抖动
let stepsRequiredWidth = 0;
// 仅在容器「宽度」变化时重测，忽略切垂直引起的高度变化，避免 ResizeObserver 自循环
let stepsLastWidth = 0;
let stepsResizeObserver: ResizeObserver | undefined;

function measureSteps() {
  const el = stepsWrap.value;
  if (!el) {
    return;
  }
  if (stepsVertical.value) {
    // 垂直态：容器宽到足以容纳水平排版所需宽度时切回水平
    if (stepsRequiredWidth && el.clientWidth >= stepsRequiredWidth) {
      stepsVertical.value = false;
    }
    return;
  }
  // 水平态：内容横向溢出容器即放不下，记录所需宽度后切垂直
  if (el.scrollWidth > el.clientWidth + 1) {
    stepsRequiredWidth = el.scrollWidth;
    stepsVertical.value = true;
  }
}

/** 步骤文案变化（切换个人/企业分支、切换语言）后复位重测：先回水平再判定是否仍放不下 */
async function recheckSteps() {
  stepsVertical.value = false;
  stepsRequiredWidth = 0;
  await nextTick();
  measureSteps();
}

watch(stepItems, recheckSteps);

onMounted(() => {
  stepsResizeObserver = new ResizeObserver(() => {
    const el = stepsWrap.value;
    if (!el || el.clientWidth === stepsLastWidth) {
      return;
    }
    stepsLastWidth = el.clientWidth;
    measureSteps();
  });
  if (stepsWrap.value) {
    stepsResizeObserver.observe(stepsWrap.value);
  }
  measureSteps();
});
onBeforeUnmount(() => stepsResizeObserver?.disconnect());

async function goNext() {
  // 个人开户须 Sumsub 已通过（VERIFIED）才放行，防绕过
  if (verifyNextBlocked.value) {
    return;
  }
  const ok = (await stepRef.value?.validate?.()) ?? true;
  if (!ok) {
    return;
  }
  await stepRef.value?.collect?.();
  kyb.setCurrentStep(currentStep.value + 1);
  // 记忆当前位置（步骤 + 分支），供暂存后再次进入恢复
  kyb.rememberPosition();
}

async function goPrev() {
  // 返回不校验，仅保存当前已填内容
  await stepRef.value?.collect?.();
  kyb.setCurrentStep(currentStep.value - 1);
  kyb.rememberPosition();
}

const savingDraft = ref(false);

/** 按当前分支保存草稿：企业→/kyb/draft、个人→/kyc/draft。 */
async function persistDraft() {
  await (kyb.accountType === 'personal'
    ? saveKycDraft(draftToKycBo(kyb.draft))
    : saveKybDraft(draftToBo(kyb.draft)));
}

async function onSaveDraft() {
  await stepRef.value?.collect?.();
  savingDraft.value = true;
  try {
    await persistDraft();
    message.success($t('kyb.draftSaved'));
    // 暂存成功后刷新基线：已写入后端，再关闭不应再提示「未暂存」
    draftBaseline.value = normalizeDraft(kyb.draft);
  } catch (error) {
    console.error('KYB: 暂存草稿失败', error);
    message.error($t('kyb.draftSaveFailed'));
  } finally {
    savingDraft.value = false;
  }
}

/**
 * 意外退出自动保存：草稿变化后防抖静默暂存，覆盖关闭 / 刷新 / 切走场景。
 * 成功后刷新基线，离开 / 关闭提示自然不再触发。
 */
const AUTO_SAVE_DEBOUNCE = 1200;
let autoSaveTimer: null | ReturnType<typeof setTimeout> = null;
/** 自动保存进行中：串行化，避免自身重入、与手动暂存 / 提交并发写同一草稿 */
let autoSaving = false;

async function autoSaveDraft() {
  // 只读 / 加载中 / 基线未就绪 / 正在手动暂存或提交 / 上一次自动保存未完 → 跳过
  if (
    readonly.value ||
    loading.value ||
    draftBaseline.value === '' ||
    savingDraft.value ||
    submitting.value ||
    autoSaving
  ) {
    return;
  }
  // 先收集当前步在途输入（与离开守卫同口径），避免「填了一半未翻页」的编辑漏存
  await stepRef.value?.collect?.();
  if (normalizeDraft(kyb.draft) === draftBaseline.value) {
    return;
  }
  autoSaving = true;
  try {
    await persistDraft();
    // 已落库，刷新基线：离开时不再误判「未暂存」
    draftBaseline.value = normalizeDraft(kyb.draft);
  } catch (error) {
    // 自动保存失败静默处理，不打断用户；下次改动或手动「暂存草稿」会再试
    console.error('KYB: 自动暂存草稿失败', error);
  } finally {
    autoSaving = false;
  }
}

watch(
  () => kyb.draft,
  () => {
    if (loading.value) {
      return;
    }
    if (autoSaveTimer) {
      clearTimeout(autoSaveTimer);
    }
    autoSaveTimer = setTimeout(autoSaveDraft, AUTO_SAVE_DEBOUNCE);
  },
  { deep: true },
);
onBeforeUnmount(() => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
  }
});

/** 是否有未暂存编辑：以当前草稿与回填基线对比（只读模式不可编辑，恒为否） */
async function hasUnsavedChanges() {
  if (readonly.value) {
    return false;
  }
  // 先把当前步骤已填内容收集进草稿，再与基线对比
  await stepRef.value?.collect?.();
  return normalizeDraft(kyb.draft) !== draftBaseline.value;
}

/** 弹出离开二次确认，返回用户是否确认离开 */
function confirmLeaveModal(): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: $t('kyb.leaveConfirm.title'),
      content: $t('kyb.leaveConfirm.content'),
      centered: true,
      okText: $t('kyb.leaveConfirm.ok'),
      cancelText: $t('kyb.leaveConfirm.cancel'),
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

// 关闭按钮：仅触发跳转，未保存确认统一由下方路由守卫处理（避免双重弹窗）
function close() {
  router.push('/');
}

// 拦截一切「路由离开」（关闭按钮 / 后退 / 地址栏跳转）：有未暂存编辑则二次确认
onBeforeRouteLeave(async () => {
  if (!(await hasUnsavedChanges())) {
    return true;
  }
  return confirmLeaveModal();
});

// 拦截刷新 / 关闭标签页：beforeunload 不能 await，用同步对比（当前步在途输入由原生提示兜底）
function onBeforeUnload(e: BeforeUnloadEvent) {
  if (
    readonly.value ||
    draftBaseline.value === '' ||
    normalizeDraft(kyb.draft) === draftBaseline.value
  ) {
    return;
  }
  e.preventDefault();
  // 兼容旧版 Chrome：必须设置 returnValue（提示文案由浏览器接管，无法自定义）
  e.returnValue = '';
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload));
onBeforeUnmount(() =>
  window.removeEventListener('beforeunload', onBeforeUnload),
);

async function onSubmit() {
  // 取消待触发的自动保存，避免与提交并发写同一草稿（提交自身会 persistDraft）
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  const accountType = kyb.accountType;
  if (!accountType) {
    message.warning($t('kyb.accountType.required'));
    return;
  }
  await stepRef.value?.collect?.();
  submitting.value = true;
  try {
    if (accountType === 'personal') {
      // 个人：先保存草稿再提交（submit 无请求体，读已存草稿）。
      await persistDraft();
      const res = await submitKyc();
      await onboarding.refreshGuide({ force: true });
      draftBaseline.value = normalizeDraft(kyb.draft);
      rejected.value = false;
      // 按 kycStatus 分流（同 applySubmittedGuard）：被拒回第一步；审核中 / 通过据 sumsub 细分。
      switch (res.kycStatus) {
        case 'REJECTED': {
          enterRejected(res.reviewRemark);
          break;
        }
        case 'REVIEW':
        case 'VERIFIED': {
          if (res.sumsubStatus === 'RETRY') {
            enterVerifyRetry();
          } else {
            enterReadonly(res.kycStatus);
          }
          break;
        }
        default: {
          enterReadonly('REVIEW');
        }
      }
      return;
    }
    // 企业：先保存草稿再提交审核（submit 无请求体，读已存草稿）
    await persistDraft();
    const res = await submitKyb();
    await onboarding.refreshGuide({ force: true });
    draftBaseline.value = normalizeDraft(kyb.draft);
    rejected.value = false;
    // 按 kybStatus 分流：被拒走可编辑被拒页，否则原地切「已提交」只读。
    switch (res.kybStatus) {
      case 'REJECTED': {
        enterRejected(res.reviewRemark);
        break;
      }
      case 'VERIFIED': {
        enterReadonly('VERIFIED');
        break;
      }
      // REVIEW 及其它非终态：按已提交审核中只读处理
      default: {
        enterReadonly('REVIEW');
      }
    }
  } catch (error) {
    console.error('KYB: 提交开户申请失败', error);
    message.error($t('kyb.submitFailed'));
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="bg-background fixed inset-0 z-[2000] flex flex-col">
    <!-- 顶栏 -->
    <header
      class="border-border flex items-center justify-between border-b px-9 py-3.5"
    >
      <div class="flex items-center gap-3.5">
        <span class="text-primary text-lg font-bold">Clink</span>
        <span class="bg-border h-4 w-px"></span>
        <span class="text-muted-foreground text-sm font-medium">
          {{ $t('kyb.topTitle') }}
        </span>
      </div>
      <div class="flex items-center gap-3">
        <Button
          v-if="!readonly && !loading"
          type="default"
          :loading="savingDraft"
          :disabled="submitting"
          @click="onSaveDraft"
        >
          {{ $t('kyb.saveDraft') }}
        </Button>
        <Button @click="close">{{ $t('kyb.close') }}</Button>
      </div>
    </header>

    <!-- 主体 -->
    <div class="flex-1 overflow-auto px-6 py-9">
      <div class="mx-auto w-full max-w-[960px]">
        <!-- 只读提示：开户申请已提交（审核中 / 已通过），仅展示资料 -->
        <div
          v-if="readonly && !loading"
          class="border-primary/30 bg-primary/5 text-foreground mb-6 rounded-lg border px-4 py-3 text-sm"
        >
          {{ readonlyTip }}
        </div>

        <!-- 被拒提示：审核未通过，可修改后重新提交（非只读） -->
        <div
          v-else-if="rejected && !loading"
          class="border-destructive/30 bg-destructive/5 text-foreground mb-6 rounded-lg border px-4 py-3 text-sm"
        >
          {{ rejectedTip }}
        </div>

        <!-- 顶部 Steps：一行放不下时切垂直标签，stepsWrap 为 ResizeObserver 测量容器 -->
        <div ref="stepsWrap">
          <Steps
            :current="currentStep - 1"
            :items="stepItems"
            size="small"
            :label-placement="stepsVertical ? 'vertical' : 'horizontal'"
            class="kyb-steps mb-8"
            :class="{ 'kyb-steps--vertical': stepsVertical }"
          />
        </div>

        <div class="bg-card border-border rounded-xl border p-8 shadow-sm">
          <Spin v-if="loading" class="block py-16 text-center" />
          <component
            :is="currentComponent"
            v-else
            ref="stepRef"
            @branch-filled="onBranchFilled"
          />

          <!-- 底部导航：只读模式 / loading 期间隐藏，避免误点「下一步」绕过守卫 -->
          <div
            v-if="!readonly && !loading"
            class="mt-7 flex items-center justify-between gap-3"
          >
            <!-- 第一步（开户类型）无上一步，改为取消并退出向导 -->
            <Button v-if="isFirst" :disabled="submitting" @click="close">
              {{ $t('kyb.cancel') }}
            </Button>
            <Button v-else :disabled="submitting" @click="goPrev">
              {{ $t('kyb.prev') }}
            </Button>
            <Button
              v-if="isLast"
              type="primary"
              :loading="submitting"
              :disabled="savingDraft || submitBlocked"
              @click="onSubmit"
            >
              {{ submitting ? $t('kyb.submitting') : $t('kyb.submit') }}
            </Button>
            <Button
              v-else
              type="primary"
              :disabled="verifyNextBlocked"
              @click="goNext"
            >
              {{ $t('kyb.next') }}
            </Button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.kyb-steps :deep(.ant-steps-item) {
  flex: 1 0 auto;
}

.kyb-steps :deep(.ant-steps-item:last-child) {
  flex: 0 0 auto;
}

/* 水平排版：标题不换行——内容总宽超过容器即横向溢出，供 measureSteps 检测「是否放得下」 */
.kyb-steps :deep(.ant-steps-item-title) {
  white-space: nowrap;
}

/* 垂直排版（一行放不下时启用）：标题在圆点下方居中并允许换行折成多行 */
.kyb-steps--vertical :deep(.ant-steps-item-title) {
  white-space: normal;
}
</style>
