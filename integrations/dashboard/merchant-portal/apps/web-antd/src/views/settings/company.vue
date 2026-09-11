<script setup lang="ts">
import type { UploadFile } from 'ant-design-vue';

import type { CompanyInfo } from '#/api/settings/company';
import type { DictData } from '#/api/system/dict/dict-data-model';

import { computed, onMounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import {
  Alert,
  Card,
  Descriptions,
  DescriptionsItem,
  message,
  Modal,
  Tag,
} from 'ant-design-vue';

import { companyFileUpdate, getCompanyInfo } from '#/api/settings/company';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { ossInfo } from '#/api/system/oss';
import pdfLogo from '#/assets/pdf.png';
import { SectionTitle } from '#/components/common/index.js';
import { useOnboardingStore } from '#/store/onboarding';
import { countryOptions } from '#/utils/country';

import CompanySkeleton from './company/company-skeleton.vue';
import IndividualInfo from './company/individual-info.vue';
import CompanyUpload from './company/upload.vue';

type FileMap = Record<
  string,
  {
    filelist: UploadFile[];
    isRequired?: boolean;
    /**
     * 按字典排序
     */
    sort: number;
    titleI18n: string;
  }
>;

// 文件信息
const fileMap = ref<FileMap>({});

// 基础信息
const companyInfo = ref<CompanyInfo | null>(null);
const companyDict = ref<DictData[]>([]);

const onboarding = useOnboardingStore();

/**
 * 主体展示分支：以 /guide 的开户类型判定（同一商户 kyb/kyc 只会启动一个，不会同时 ≠REQUIRED）。
 * - kycStatus ≠ REQUIRED（走了个人开户，含审核中 / 被拒）→ 展示个人主体资料；
 * - 否则（企业开户 kybStatus≠REQUIRED，或都未开户兜底）→ 展示企业资料。
 * 不再要求 VERIFIED：使审核中的个人开户也按个人分支渲染，避免误调企业接口取到空数据。
 */
const isIndividual = computed(() => onboarding.kycStatus !== 'REQUIRED');

onMounted(async () => {
  // 分支判定仍以 /guide 为准（得先知道企业 / 个人，才知道调哪个详情接口）。
  // 个人分支的主体数据与状态由 IndividualInfo 子组件自行调 /individual 接口，不再读 guide。
  await onboarding.refreshGuide();
  if (!isIndividual.value) {
    await loadCompanyInfo();
  }
});

/** 加载企业主体信息 + 文件（原企业分支逻辑） */
async function loadCompanyInfo() {
  const [dict, resp] = await Promise.all([
    dictDataInfo(DictEnum.company_files_type),
    getCompanyInfo(),
  ]);
  companyDict.value = dict;

  // 转换
  Object.keys(resp.extInfo.companyFiles).forEach(async (key) => {
    const isRequired = resp.extInfo.companyFiles[key]?.isRequired;
    const title = dict.find((item) => item.dictValue === key)?.dictLabel || key;
    const sort = dict.find((item) => item.dictValue === key)?.dictSort || 0;
    // 存放空键值对
    fileMap.value[key] = {
      isRequired,
      filelist: [],
      titleI18n: title,
      sort,
    };
    // 如果为空就不走oss查询 否则会404
    if ((resp.extInfo.companyFiles[key]?.files ?? []).length > 0) {
      // 获取文件信息
      const fileInfo = await ossInfo(resp.extInfo.companyFiles[key]!.files);
      // push
      const transformFile: UploadFile[] = fileInfo.map((item) => {
        // pdf情况
        if (item.fileSuffix.includes('pdf')) {
          return {
            uid: item.ossId,
            name: item.originalName,
            type: 'application/pdf',
            url: item.url,
            thumbUrl: pdfLogo, // 缩略图 显示pdf
            status: 'done',
          };
        }
        // image
        return {
          uid: item.ossId,
          name: item.originalName,
          url: item.url,
          status: 'done',
        };
      });
      // 赋值
      fileMap.value[key] = {
        filelist: transformFile,
        isRequired,
        titleI18n: title,
        sort,
      };
    }
    // 等待文件信息加载完成后赋值
    companyInfo.value = resp;
  });
  // 排序
  const sortedObj = new Map(
    [...Object.entries(fileMap.value)].sort((a, b) => a[1].sort - b[1].sort),
  );
  const sortedObjAsObject = Object.fromEntries(sortedObj);
  fileMap.value = sortedObjAsObject;
}

/**
 * 通用的更新文件方法
 */
async function fileUpdate() {
  const records: Record<string, { files: string[] }> = {};
  Object.entries(fileMap.value).forEach(([key, value]) => {
    records[key] = {
      files: value.filelist.map((item) => item.uid),
    };
  });

  await companyFileUpdate({
    companyFiles: records,
  });
}

async function handleUploadSuccess() {
  // await fileUpdate();
}

async function handleDelete(key: string, file: UploadFile) {
  if (!Reflect.has(fileMap.value, key)) {
    return;
  }
  const objWrapper = fileMap.value[key]!;
  // 删除对应的uid
  objWrapper.filelist.splice(
    objWrapper.filelist.findIndex((item) => item.uid === file.uid),
    1,
  );
  // await fileUpdate();
}

function confirmSubmit() {
  // 校验
  for (const entry of Object.entries(fileMap.value)) {
    const [key, obj] = entry;
    if (obj.isRequired && obj.filelist?.length === 0) {
      const title =
        companyDict.value.find((item) => item.dictValue === key)?.dictLabel ||
        key;
      message.warning(
        $t('settings.company.file.fileRequiredMessage', { type: title }),
      );
      throw new Error('must upload file');
    }
  }

  Modal.confirm({
    title: $t('pages.common.tip'),
    content: $t('settings.company.file.confirmSave'),
    centered: true,
    okButtonProps: {
      danger: true,
    },
    async onOk() {
      // 保存
      await fileUpdate();
    },
    onCancel() {
      return false;
    },
  });
}

const countryCodeToString = computed(() => {
  if (!companyInfo.value) {
    return '-';
  }
  const found = countryOptions().find(
    (item) => item.value === companyInfo.value!.countryCode,
  );
  return found ? found.label : companyInfo.value!.countryCode;
});
</script>

<template>
  <div>
    <!-- 个人认证通过：展示个人主体资料 -->
    <IndividualInfo v-if="isIndividual" />

    <!-- 企业（默认）：展示企业资料 + 文件 -->
    <div
      v-else-if="companyInfo"
      class="container mb-10 mt-6 flex flex-col gap-6"
      id="company-page"
    >
      <div class="flex flex-col gap-2">
        <SectionTitle>
          {{ $t('settings.company.general') }}
        </SectionTitle>

        <Card size="small" :bordered="false">
          <Descriptions class="mt-3">
            <DescriptionsItem :label="$t('settings.company.companyName')">
              {{ companyInfo.entityName ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('settings.company.registrationNumber')"
            >
              {{ companyInfo.licenseNumber ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('settings.company.officialWebsite')">
              {{ companyInfo.domain ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('settings.company.address')">
              {{ companyInfo.address ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('settings.company.registrationCountry')"
            >
              {{ countryCodeToString }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('settings.company.note')">
              {{ companyInfo.remark ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('settings.company.companyIntroduction')"
            >
              {{ companyInfo.intro ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('settings.company.taxRegistrationNumber')"
            >
              {{ companyInfo.taxNumber ?? '-' }}
            </DescriptionsItem>
          </Descriptions>
        </Card>
      </div>
      <div class="flex flex-col gap-2">
        <SectionTitle>
          {{ $t('settings.company.contact') }}
        </SectionTitle>
        <Card size="small" :bordered="false">
          <Descriptions class="mt-3">
            <DescriptionsItem :label="$t('settings.company.email')">
              {{ companyInfo.email ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('settings.company.name')">
              {{ companyInfo.nickName ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('settings.company.phoneNumber')">
              {{ companyInfo.phonenumber ?? '-' }}
            </DescriptionsItem>
          </Descriptions>
        </Card>
      </div>
      <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between">
          <SectionTitle>
            {{ $t('settings.company.files') }}
          </SectionTitle>
          <a-button type="primary" @click="confirmSubmit">
            {{ $t('settings.company.file.save') }}
          </a-button>
        </div>
        <div class="flex gap-5">
          <Card class="flex-1" size="small" :bordered="false">
            <div
              :class="
                cn('grid flex-1 grid-cols-2 gap-2 rounded-[6px]', 'h-fit')
              "
            >
              <div
                v-for="key in Object.keys(fileMap)"
                :key="key"
                class="flex-1 overflow-hidden p-[20px]"
              >
                <div class="mb-4 flex items-center gap-2">
                  <div class="text-[16px] font-semibold leading-[22px]">
                    {{ fileMap[key]!.titleI18n }}
                  </div>
                  <Tag color="warning" v-if="fileMap[key]!.isRequired">
                    {{ $t('settings.company.file.fileRequired') }}
                  </Tag>
                </div>
                <CompanyUpload
                  v-access:code="['company:file:update']"
                  v-model:value="fileMap[key]!.filelist"
                  @success="handleUploadSuccess"
                  @remove="(file) => handleDelete(key, file)"
                />
              </div>
            </div>
          </Card>

          <div class="flex max-w-[300px] flex-col gap-5">
            <Alert
              type="info"
              show-icon
              :description="$t('settings.company.file.fileTypeTip')"
            />
            <Alert
              type="info"
              show-icon
              :description="$t('settings.company.file.fileRequirementsTip')"
            />
          </div>
        </div>
      </div>
    </div>
    <CompanySkeleton v-else class="container" />
  </div>
</template>

<style lang="scss">
#company-page {
  .ant-descriptions-item {
    &-label {
      @apply min-w-[160px] text-sm font-bold text-[#353A44];
    }

    &-content {
      @apply text-sm text-[#353A44];
    }
  }

  // 修改为设计图的两列布局
  .ant-upload-list.ant-upload-list-picture {
    display: grid;
    grid-template-columns: repeat(1, minmax(0, 1fr));
    gap: 20px;

    .ant-upload-list-item-name {
      cursor: pointer;
    }

    // 不显示before/after 在grid布局中会占位
    &::before {
      display: none;
    }

    &::after {
      display: none;
    }

    // pdf缩略图居中显示
    .ant-upload-list-item-thumbnail:has(img[alt*='.pdf']) {
      display: flex;
      justify-content: center;

      img.ant-upload-list-item-image {
        width: 36px;
      }
    }
  }
}
</style>
