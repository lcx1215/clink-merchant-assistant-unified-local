<script setup lang="ts">
import type { UploadFile } from 'ant-design-vue';

import type { CompanyInfo } from '#/api/settings/company';
import type { DictData } from '#/api/system/dict/dict-data-model';

import { ref } from 'vue';
import { useRoute } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import { Alert, message, Tag } from 'ant-design-vue';

import { requestClient } from '#/api/request';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { ossInfo } from '#/api/system/oss';
import pdfLogo from '#/assets/pdf.png';
import { $t } from '#/locales';

import CompanyUpload from '../../../company/upload.vue';
import { merchantEmitter } from './emitter';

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

function merchantSaveCompanyFile(data: {
  companyFiles: CompanyInfo['extInfo'];
  merchantId: string;
}) {
  return requestClient.postWithMsg(
    '/platform/merchant/entity/updateFileList',
    data,
  );
}

// 文件信息
const fileMap = ref<FileMap>({});
const companyDict = ref<DictData[]>([]);

const route = useRoute();
const merchantId = route.params.id as string;

interface Props {
  extInfo: CompanyInfo['extInfo'];
}

const [Modal, modalApi] = useVbenModal({
  onClosed,
  onConfirm: confirmSubmit,
  fullscreenButton: false,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { extInfo } = modalApi.getData() as Props;
    // 展平数组 提取所有ossId
    const ossIdFlatList = Object.values(extInfo.companyFiles).flatMap(
      (item) => item.files ?? [],
    );

    // 并行处理 字典获取挺慢的 要1.x秒
    const [dict, resp] = await Promise.all([
      // 获取字典信息用于国际化展示
      dictDataInfo(DictEnum.company_files_type),
      // 避免重复请求接口 一次请求然后过滤获取
      // 空数组请求接口会报错 这里需要判断 空可以跳过接口获取
      ossIdFlatList.length > 0 ? ossInfo(ossIdFlatList) : [],
    ]);
    companyDict.value = dict;

    // 转换为antd uploadFile格式
    Object.keys(extInfo.companyFiles).forEach((key) => {
      // 是否必填 展示/校验使用
      const isRequired = extInfo.companyFiles[key]?.isRequired;
      // i18n转换
      const title =
        dict.find((item) => item.dictValue === key)?.dictLabel || key;
      // 按字典来排序
      const sort = dict.find((item) => item.dictValue === key)?.dictSort || 0;
      // 当前类目下的文件ossId列表
      const ossIdListForCategory = extInfo.companyFiles[key]?.files ?? [];
      // 过滤已有的文件 转换为antd uploadFile格式
      const transformFile: UploadFile[] = resp
        .filter((item) => ossIdListForCategory.includes(item.ossId))
        .map((item) => {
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
    });
    // 排序
    const sortedObj = new Map(
      [...Object.entries(fileMap.value)].sort((a, b) => a[1].sort - b[1].sort),
    );
    const sortedObjAsObject = Object.fromEntries(sortedObj);
    fileMap.value = sortedObjAsObject;

    modalApi.modalLoading(false);
  },
});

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

async function confirmSubmit() {
  try {
    modalApi.lock(true);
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
    await fileUpdate();
    modalApi.close();
    merchantEmitter.emit('reload');
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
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
  // save
  await merchantSaveCompanyFile({
    companyFiles: records as any,
    merchantId,
  });
}

function onClosed() {
  companyDict.value = [];
  fileMap.value = {};
}
</script>

<template>
  <Modal :title="$t('settings.company.files')" class="w-[800px]">
    <div class="flex flex-col gap-2">
      <div class="flex flex-col gap-5">
        <div
          :class="
            cn('grid flex-1 grid-cols-2 gap-2 rounded-[6px]', 'border', 'h-fit')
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
        <div class="flex flex-col gap-5">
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
  </Modal>
</template>
