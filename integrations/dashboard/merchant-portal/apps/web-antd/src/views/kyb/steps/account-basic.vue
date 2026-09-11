<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';

import { Button, message } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { mockSumsubVerified } from '#/api/portal/kyb';
import { $t } from '#/locales';
import { useKybStore } from '#/store/kyb';
import { useOnboardingStore } from '#/store/onboarding';

import { accountBasicSchema } from '../data';
import { KYB_TEST_DATA_COMPANY, KYB_TEST_DATA_INDIVIDUAL } from './test-data';
import { uploadTestRequiredFiles } from './test-files';

// 填充测试数据后通知父级：把联系人 / 备注同步进当前分支的 branch 快照，维持
// 「draft 与 branch 快照一致」不变式，避免切换开户类型时企业测试值漏进个人分支。
const emit = defineEmits<{ branchFilled: [] }>();

const kyb = useKybStore();
const onboarding = useOnboardingStore();

const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  wrapperClass: 'grid-cols-2 gap-x-5',
  commonConfig: {
    componentProps: { class: 'w-full', allowClear: true },
  },
  schema: accountBasicSchema(),
  showDefaultActions: false,
});

// UAT 专属：一键填示例数据，生产不渲染
const isSandbox = import.meta.env.MODE !== 'production';
const filled = ref(false);
// 文件上传中（企业分支填充时同步上传必填空白 PDF）：按钮 loading + 防重复点击
const filling = ref(false);

async function fillTestData() {
  if (filling.value) {
    return;
  }
  const isPersonal = kyb.accountType === 'personal';
  const data = isPersonal ? KYB_TEST_DATA_INDIVIDUAL : KYB_TEST_DATA_COMPANY;
  kyb.patchDraft(data);
  formApi.setValues(kyb.draft);
  // 通知父级把联系人 / 备注同步进当前分支快照（填充绕过了表单输入，父级 watch 不会自动感知）
  emit('branchFilled');

  // 个人开户：无企业文件上传步骤，改为调 mock-verified 让第 4 步 Sumsub 身份验证直接 VERIFIED，
  // 免去手动走验证流程。sumsub 状态权威在 /guide，标记后刷新以让第 4 步闸口读到 VERIFIED。
  // filled 置于成功后：失败保持 false，按钮回落「填充」而非误显已完成。
  if (isPersonal) {
    filling.value = true;
    try {
      await mockSumsubVerified();
      await onboarding.refreshGuide({ force: true });
      filled.value = true;
      message.success($t('kyb.testDataFill.sumsubVerified'));
    } catch (error) {
      console.error('KYB 测试填充：模拟 Sumsub 验证通过失败', error);
      message.error($t('kyb.testDataFill.sumsubFailed'));
    } finally {
      filling.value = false;
    }
    return;
  }

  // 企业开户：为必填文件类型各生成一份空白 PDF 真实上传，拿 ossId 写入草稿，
  // 使第四步文件上传随之满足必填校验（回显由该步 watch(draft.files) 初始化）。
  // filled 置于上传成功后：失败则保持 false，按钮回落「填充」而非误显已完成。
  filling.value = true;
  try {
    const files = await uploadTestRequiredFiles();
    Object.entries(files).forEach(([id, meta]) => kyb.setFile(id, meta));
    filled.value = true;
    message.success($t('kyb.testDataFill.filesUploaded'));
  } catch (error) {
    console.error('KYB 测试填充：上传必填空白 PDF 失败', error);
    message.error($t('kyb.testDataFill.filesFailed'));
  } finally {
    filling.value = false;
  }
}

// 切换开户类型时复位填充态：filled 不分分支，企业填充后切到个人若不复位会误显「已填充」。
// 切到新分支尚未填充，回落初始态，重新点「填充」按对应分支处理。
watch(
  () => kyb.accountType,
  () => {
    filled.value = false;
  },
);

onMounted(() => {
  formApi.setValues(kyb.draft);
});

async function validate() {
  const { valid } = await formApi.validate();
  return valid;
}
async function collect() {
  kyb.patchDraft(await formApi.getValues());
}
defineExpose({ collect, validate });
</script>

<template>
  <div>
    <h2 class="text-foreground mb-6 text-xl font-bold">
      {{ $t('kyb.steps.accountBasic') }}
    </h2>

    <!-- UAT 专属：一键填充示例数据，生产环境不渲染 -->
    <div
      v-if="isSandbox"
      class="border-primary/30 bg-primary/5 mb-5 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3"
    >
      <div class="flex-1">
        <div class="text-foreground text-sm font-semibold">
          {{
            filled
              ? $t('kyb.testDataFill.filledTitle')
              : $t('kyb.testDataFill.title')
          }}
        </div>
        <div class="text-muted-foreground mt-0.5 text-xs leading-relaxed">
          {{
            filled
              ? $t('kyb.testDataFill.filledHint')
              : $t('kyb.testDataFill.hint')
          }}
        </div>
      </div>
      <Button
        size="small"
        type="primary"
        ghost
        :loading="filling"
        @click="fillTestData"
      >
        {{
          filled ? $t('kyb.testDataFill.refill') : $t('kyb.testDataFill.fill')
        }}
      </Button>
    </div>

    <Form />
  </div>
</template>
