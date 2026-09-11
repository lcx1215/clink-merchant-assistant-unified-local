<script setup lang="ts">
import type {
  UploadChangeParam,
  UploadFile,
  UploadProps,
} from 'ant-design-vue';
import type { RuleObject } from 'ant-design-vue/es/form';

import type {
  MarketplaceSkillStatus,
  PolishSkillTaskFailure,
  TipsConfig,
  UploadDrawerState,
} from './type';

import { computed, nextTick, reactive, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { CheckCircleOutlined, FileZipOutlined } from '@ant-design/icons-vue';
import {
  Button,
  Checkbox,
  Form,
  FormItem,
  Input,
  message,
  Select,
  Skeleton,
  Textarea,
  Upload,
} from 'ant-design-vue';

import { getDictOptions } from '#/utils/dict';
import { useBeforeCloseDiff } from '#/utils/popup';

import {
  merchantSkillCreate,
  merchantSkillDetail,
  merchantSkillFailure,
  merchantSkillUpdate,
} from './api';
import FailureDetail from './failure-detail.vue';

const emit = defineEmits<{ reload: [] }>();

/** 单文件 ZIP 上限 10MB */
const MAX_SIZE_MB = 10;

/** 抽屉模式: create 新建上传 / edit 编辑元信息(无文件上传) / reupload 失败后重新上传(文件必填) */
const drawerMode = ref<UploadDrawerState['mode']>('create');
const editSkillId = ref<string>();
const editStatus = ref<MarketplaceSkillStatus>();
const originalVersion = ref('');
/** edit 与 reupload 都基于已有 Skill 回填元信息 */
const isEdit = computed(() => drawerMode.value === 'edit');
const isReupload = computed(() => drawerMode.value === 'reupload');
/** reupload 顶部展示的失败详情 */
const failureDetail = ref<PolishSkillTaskFailure>();
/** 编辑/重新上传拉详情回填时展示骨架屏 */
const detailLoading = ref(false);

const tipsEnabled = ref(true);
const fileList = ref<UploadFile[]>([]);
const submitLoading = ref(false);
const hasUploadFile = computed(() => fileList.value.length > 0);
const isPublishedEdit = computed(
  () => isEdit.value && editStatus.value === 'PUBLISHED',
);
const isVersionDisabled = computed(
  () => isEdit.value && (isPublishedEdit.value || !hasUploadFile.value),
);

const formValues = reactive({
  skillName: '',
  version: '',
  versionNote: '',
  category: 'Communication',
  summary: '',
  tipAmounts: '$2, $5, $10',
  tipNote: '',
  // 已选文件名, 仅用于参与表单校验(编辑模式可选, 其它模式必填)
  file: '',
});

const formRules = reactive<Record<string, RuleObject[]>>({
  skillName: [
    {
      required: true,
      message: $t('ui.formRules.required'),
      trigger: ['change', 'blur'],
    },
  ],
  version: [
    {
      required: true,
      message: $t('ui.formRules.required'),
      trigger: ['change', 'blur'],
    },
    {
      validator(_rule: RuleObject, value: string) {
        if (
          editStatus.value === 'READY' &&
          hasUploadFile.value &&
          value?.trim() === originalVersion.value.trim()
        ) {
          return Promise.reject($t('developer.uploadDrawer.versionMustChange'));
        }
        return Promise.resolve();
      },
      trigger: ['change', 'blur'],
    },
  ],
  category: [
    {
      required: true,
      message: $t('ui.formRules.selectRequired'),
      trigger: 'change',
    },
  ],
  tipAmounts: [
    {
      required: true,
      validator(_rule: RuleObject, value: string) {
        if (tipsEnabled.value && !value?.trim()) {
          return Promise.reject($t('ui.formRules.required'));
        }
        return Promise.resolve();
      },
      trigger: ['change', 'blur'],
    },
  ],
  file: [
    {
      required: true,
      validator() {
        // 编辑模式文件可选(留空仅更新元信息); create / reupload 必传
        if (!isEdit.value && !formValues.file) {
          return Promise.reject($t('developer.polishSkill.uploadRequired'));
        }
        return Promise.resolve();
      },
      trigger: 'change',
    },
  ],
});

const { validateInfos, validate, resetFields } = Form.useForm(
  formValues,
  formRules,
);

function getFormSnapshot() {
  return JSON.stringify({
    category: formValues.category,
    file: formValues.file,
    skillName: formValues.skillName,
    summary: formValues.summary,
    tipAmounts: formValues.tipAmounts,
    tipNote: formValues.tipNote,
    tipsEnabled: tipsEnabled.value,
    version: formValues.version,
    versionNote: formValues.versionNote,
  });
}

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    currentGetter: getFormSnapshot,
    initializedGetter: getFormSnapshot,
  },
);

/** 校验并在失败时滚动到第一个报错项 */
async function validateAndScroll() {
  try {
    await validate();
    return true;
  } catch {
    await nextTick();
    const el = document.querySelector(
      '.ant-form-item-has-error',
    ) as HTMLElement | null;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }
}

/** 编辑/重新上传时展示的审核检查项 */
const reviewChecks = computed(() => [
  $t('developer.uploadDrawer.reviewCheckVersion'),
  $t('developer.uploadDrawer.reviewCheckSchema'),
  $t('developer.uploadDrawer.reviewCheckSecurity'),
  $t('developer.uploadDrawer.reviewCheckPayment'),
]);

const drawerTitle = computed(() => {
  if (isReupload.value) {
    return $t('developer.uploadDrawer.reuploadTitle');
  }
  return isEdit.value
    ? $t('developer.uploadDrawer.editTitle')
    : $t('developer.uploadDrawer.title');
});

const [Drawer, drawerApi] = useVbenDrawer({
  class: 'w-[480px]',
  confirmText: $t('developer.uploadDrawer.submit'),
  cancelText: $t('developer.uploadDrawer.cancel'),
  onBeforeClose,
  onConfirm: handleSubmit,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return;
    }
    resetInitialized();
    const data = (drawerApi.getData() as UploadDrawerState) ?? {
      mode: 'create',
    };
    drawerMode.value = data.mode;
    editSkillId.value = data.skillId;
    editStatus.value = data.status;
    // edit / reupload 都需要回填已有元信息
    if ((data.mode === 'edit' || data.mode === 'reupload') && data.skillId) {
      await loadDetail(data.skillId);
    }
    await markInitialized();
  },
  onClosed() {
    resetFields();
    fileList.value = [];
    tipsEnabled.value = true;
    editSkillId.value = undefined;
    editStatus.value = undefined;
    originalVersion.value = '';
    failureDetail.value = undefined;
    detailLoading.value = false;
    submitLoading.value = false;
    drawerMode.value = 'create';
    resetInitialized();
  },
});

/** 编辑 / 重新上传: 拉详情回填表单; reupload 额外拉失败详情顶部展示 */
async function loadDetail(skillId: string) {
  try {
    detailLoading.value = true;
    const detail = await merchantSkillDetail(skillId);
    formValues.skillName = detail.name ?? '';
    originalVersion.value = detail.versionNo ?? '';
    formValues.version = originalVersion.value;
    formValues.versionNote = detail.versionNote ?? '';
    formValues.category = detail.category ?? '';
    formValues.summary = detail.summary ?? '';
    // tipsConfigJson 是 JSON 字符串, 需解析
    const tips = parseTipsConfig(detail.tipsConfigJson);
    tipsEnabled.value = tips.enabled ?? false;
    formValues.tipAmounts = (tips.amounts ?? []).join(', ');
    formValues.tipNote = tips.note ?? '';
    // 重新上传: 顶部展示失败原因
    if (isReupload.value) {
      failureDetail.value = await merchantSkillFailure(skillId);
    }
  } catch (error) {
    console.error(error);
  } finally {
    detailLoading.value = false;
  }
}

/** 解析 tipsConfigJson 字符串 */
function parseTipsConfig(raw: null | string): TipsConfig {
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw) as TipsConfig;
  } catch {
    return {};
  }
}

/** 阻止自动上传, 仅保留原始文件供提交时使用 */
const beforeUpload: UploadProps['beforeUpload'] = (file) => {
  const isZip =
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed' ||
    file.name.toLowerCase().endsWith('.zip');
  if (!isZip) {
    message.error($t('developer.polishSkill.invalidFormat'));
    return Upload.LIST_IGNORE;
  }
  const isLtMax = file.size / 1024 / 1024 <= MAX_SIZE_MB;
  if (!isLtMax) {
    message.error(
      $t('developer.polishSkill.exceedSize', { size: MAX_SIZE_MB }),
    );
    return Upload.LIST_IGNORE;
  }
  // 同步文件名到表单模型, 触发文件必填校验
  formValues.file = file.name;
  // 返回 false: 阻止自动上传, 文件仍会进入 fileList(含 originFileObj)供提交时使用
  return false;
};

function handleUploadChange(info: UploadChangeParam) {
  fileList.value = info.fileList.slice(-1);
  formValues.file = fileList.value[0]?.name ?? '';
  void nextTick(() => {
    void validate(['file']).catch(() => undefined);
  });
}

function handleRemove() {
  fileList.value = [];
  formValues.file = '';
  void nextTick(() => {
    void validate(['version']).catch(() => undefined);
  });
}

/** tips 金额字符串 -> 数组 */
function parseTipAmounts() {
  return tipsEnabled.value
    ? formValues.tipAmounts
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : undefined;
}

async function handleSubmit() {
  if (detailLoading.value || submitLoading.value) {
    return;
  }
  // 编辑 / 重新上传: 走 update 分支
  if (isEdit.value || isReupload.value) {
    return handleUpdate();
  }
  // 校验(含文件必填); 失败滚动到报错项
  if (!(await validateAndScroll())) {
    return;
  }
  const raw = fileList.value[0]?.originFileObj ?? fileList.value[0];
  try {
    submitLoading.value = true;
    drawerApi.drawerLoading(true);
    await merchantSkillCreate(raw as unknown as File, {
      name: formValues.skillName,
      versionNo: formValues.version,
      category: formValues.category,
      summary: formValues.summary || undefined,
      tipsEnabled: tipsEnabled.value,
      tipAmounts: parseTipAmounts(),
      tipNote: tipsEnabled.value ? formValues.tipNote || undefined : undefined,
      forceValidation: false,
    });
    message.success($t('developer.polishSkill.createSuccess'));
    resetInitialized();
    emit('reload');
    drawerApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    submitLoading.value = false;
    drawerApi.drawerLoading(false);
  }
}

/**
 * 编辑 / 重新上传提交:
 * - edit: 不选文件仅更新元信息; 选文件则重新上传 ZIP 触发新版本润色
 * - reupload: 文件必填, 上传修复后的 ZIP 触发新版本润色
 */
async function handleUpdate() {
  if (!editSkillId.value) {
    return;
  }
  // 校验(reupload 文件必填, edit 文件可选); 失败滚动到报错项
  if (!(await validateAndScroll())) {
    return;
  }
  const raw = isPublishedEdit.value
    ? undefined
    : (fileList.value[0]?.originFileObj ?? fileList.value[0]);
  try {
    submitLoading.value = true;
    drawerApi.drawerLoading(true);
    await merchantSkillUpdate(
      editSkillId.value,
      {
        name: formValues.skillName,
        category: formValues.category,
        summary: formValues.summary || undefined,
        tipsEnabled: tipsEnabled.value,
        tipAmounts: parseTipAmounts(),
        tipNote: tipsEnabled.value
          ? formValues.tipNote || undefined
          : undefined,
        ...(isPublishedEdit.value
          ? {}
          : {
              // 传文件时携带版本号(留空则后端自动递增 patch)
              versionNo: raw ? formValues.version || undefined : undefined,
              versionNote: formValues.versionNote || undefined,
            }),
      },
      raw ? (raw as unknown as File) : undefined,
    );
    message.success($t('developer.uploadDrawer.updateSuccess'));
    resetInitialized();
    emit('reload');
    drawerApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    submitLoading.value = false;
    drawerApi.drawerLoading(false);
  }
}

const options = getDictOptions(DictEnum.skill_sarketplace_category);
</script>

<template>
  <Drawer :title="drawerTitle">
    <template #footer>
      <div :class="cn('flex items-center gap-2')">
        <Button
          :disabled="detailLoading || submitLoading"
          @click="drawerApi.close()"
        >
          {{ $t('developer.uploadDrawer.cancel') }}
        </Button>
        <Button
          type="primary"
          :disabled="detailLoading"
          :loading="submitLoading"
          @click="handleSubmit"
        >
          {{ $t('developer.uploadDrawer.submit') }}
        </Button>
      </div>
    </template>

    <!-- 编辑/重新上传拉详情回填时展示骨架屏 -->
    <Skeleton v-if="detailLoading" active :paragraph="{ rows: 8 }" />
    <div v-else :class="cn('flex flex-col gap-4')">
      <!-- 重新上传: 顶部展示失败原因 -->
      <FailureDetail
        v-if="isReupload"
        :detail="failureDetail"
        :skill-name="formValues.skillName"
      />

      <p class="text-muted-foreground text-sm leading-relaxed">
        {{
          isReupload
            ? $t('developer.uploadDrawer.reuploadDescription')
            : isEdit
              ? $t('developer.uploadDrawer.editDescription')
              : $t('developer.uploadDrawer.description')
        }}
      </p>

      <!-- 编辑/重新上传: 说明本次更新沿用与上传一致的审核流程 -->
      <section
        v-if="isEdit || isReupload"
        :class="
          cn(
            'flex flex-col gap-2 rounded-lg border p-3',
            'border-border bg-muted/40',
          )
        "
      >
        <strong class="text-foreground text-sm">
          {{ $t('developer.uploadDrawer.reviewNoteTitle') }}
        </strong>
        <span class="text-muted-foreground text-xs leading-relaxed">
          {{ $t('developer.uploadDrawer.reviewNoteDesc') }}
        </span>
        <ul :class="cn('mt-1 flex flex-col gap-1')">
          <li
            v-for="check in reviewChecks"
            :key="check"
            :class="
              cn('text-muted-foreground flex items-center gap-1.5 text-xs')
            "
          >
            <CheckCircleOutlined class="text-[12px] text-orange-500" />
            {{ check }}
          </li>
        </ul>
      </section>

      <!-- 表单字段 -->
      <Form layout="vertical" :class="cn('flex flex-col')">
        <!-- ZIP 上传区：Published 编辑隐藏；其它编辑可选；新建/重新上传必传 -->
        <FormItem
          v-if="!isPublishedEdit"
          :label="$t('developer.uploadDrawer.skillPackage')"
          :required="!isEdit"
          v-bind="validateInfos.file"
        >
          <Upload.Dragger
            v-model:file-list="fileList"
            accept=".zip"
            :max-count="1"
            :before-upload="beforeUpload"
            @change="handleUploadChange"
            @remove="handleRemove"
          >
            <p class="ant-upload-drag-icon">
              <FileZipOutlined />
            </p>
            <p class="ant-upload-text">
              {{ $t('developer.uploadDrawer.selectZip') }}
            </p>
            <p class="ant-upload-hint">
              {{
                isReupload
                  ? $t('developer.uploadDrawer.reuploadDropzoneHint')
                  : isEdit
                    ? $t('developer.uploadDrawer.editDropzoneHint')
                    : $t('developer.uploadDrawer.dropzoneHint')
              }}
            </p>
          </Upload.Dragger>
        </FormItem>

        <FormItem
          :label="$t('developer.uploadDrawer.skillName')"
          v-bind="validateInfos.skillName"
        >
          <Input
            v-model:value="formValues.skillName"
            :placeholder="$t('developer.uploadDrawer.skillNamePlaceholder')"
          />
        </FormItem>

        <FormItem
          :label="$t('developer.uploadDrawer.version')"
          :extra="$t('developer.uploadDrawer.versionHelp')"
          v-bind="validateInfos.version"
        >
          <Input
            v-model:value="formValues.version"
            :disabled="isVersionDisabled"
            placeholder="v1.0.0"
          />
        </FormItem>

        <FormItem
          v-if="isEdit || isReupload"
          :label="$t('developer.uploadDrawer.versionNote')"
          :extra="$t('developer.uploadDrawer.versionNoteHelp')"
        >
          <Textarea
            v-model:value="formValues.versionNote"
            :disabled="isVersionDisabled"
            :rows="2"
            :placeholder="$t('developer.uploadDrawer.versionNotePlaceholder')"
          />
        </FormItem>

        <FormItem
          :label="$t('developer.uploadDrawer.category')"
          v-bind="validateInfos.category"
        >
          <Select v-model:value="formValues.category" :options="options" />
        </FormItem>

        <FormItem
          :label="$t('developer.uploadDrawer.summary')"
          v-bind="validateInfos.summary"
        >
          <Textarea
            v-model:value="formValues.summary"
            :rows="3"
            :placeholder="$t('developer.uploadDrawer.summaryPlaceholder')"
          />
        </FormItem>

        <!-- Tips 配置 -->
        <section :class="cn('mb-6 flex flex-col gap-3 rounded-lg border p-3')">
          <label :class="cn('flex cursor-pointer items-start gap-2.5')">
            <Checkbox v-model:checked="tipsEnabled" class="mt-0.5" />
            <span :class="cn('flex flex-col gap-0.5')">
              <strong class="text-foreground text-sm">
                {{ $t('developer.uploadDrawer.enableTips') }}
              </strong>
              <span class="text-muted-foreground text-xs leading-relaxed">
                {{ $t('developer.uploadDrawer.enableTipsDesc') }}
              </span>
            </span>
          </label>
          <div
            :class="
              cn(
                'flex flex-col',
                !tipsEnabled && 'pointer-events-none opacity-50',
              )
            "
          >
            <FormItem
              :label="$t('developer.uploadDrawer.tipAmounts')"
              :extra="$t('developer.uploadDrawer.tipAmountsHelp')"
              v-bind="validateInfos.tipAmounts"
            >
              <Input v-model:value="formValues.tipAmounts" />
            </FormItem>
          </div>
        </section>
      </Form>
    </div>
  </Drawer>
</template>

<style scoped>
:deep(
  .ant-form-item-has-error .ant-upload-wrapper .ant-upload.ant-upload-drag
) {
  border-color: hsl(var(--destructive));
}
</style>
