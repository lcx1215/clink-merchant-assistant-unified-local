<script setup lang="ts">
import type { UploadFile } from 'ant-design-vue';

import { computed, reactive, watch } from 'vue';

import { DictEnum } from '@vben/constants';

import { Tag } from 'ant-design-vue';

import { isRequiredFileType } from '#/api/portal/kyb';
import { ossInfo } from '#/api/system/oss';
import pdfLogo from '#/assets/pdf.png';
import { $t } from '#/locales';
import { useKybStore } from '#/store/kyb';
import { getDictOptions } from '#/utils/dict';
// 复用「系统设置 - 公司管理」的上传组件：与其上传接口（uploadApi + UploadType:tenant_file_pdf）、
// 格式要求（picture 列表 + PDF 缩略图、预览、删除二次确认）保持完全一致
import CompanyUpload from '#/views/settings/company/upload.vue';

const kyb = useKybStore();

const files = computed(() => kyb.draft.files ?? {});

/** 企业开户所需文件清单：来自字典 company_files_type（按 dictSort 排序） */
const fileRequirements = computed(() =>
  [...getDictOptions(DictEnum.company_files_type)]
    .sort((a, b) => (a.dictSort ?? 0) - (b.dictSort ?? 0))
    .map((item) => {
      const id = String(item.value);
      return { id, title: item.label, required: isRequiredFileType(id) };
    }),
);

/** 每个文件类型对应一份 antd 上传列表（CompanyUpload 的 v-model:value） */
const fileListMap = reactive<Record<string, UploadFile[]>>({});

/**
 * 由草稿文件元信息构建一条 antd 回显项。
 * 标记 type=application/pdf 让预览走 CompanyUpload 的 PDF 分支（window.open(url)）；
 * url 不在草稿里，挂载后按 ossId 批量走 ossInfo 换取（见 hydratePreviewUrls），与系统设置页同源。
 */
function toDoneFile(reqId: string, meta: { name?: string; ossId?: string }) {
  return {
    uid: meta.ossId,
    name: meta.name ?? reqId,
    status: 'done',
    thumbUrl: pdfLogo,
    type: 'application/pdf',
  } as UploadFile;
}

/**
 * 按 ossId 批量向 OSS 换取真实预览 url，补进已渲染的回显项。
 * 草稿（本地填充 / 服务端 /kyb/draft 回填）只有 ossId，缺 url 预览会 window.open('') 破图；
 * 复用系统设置页 company.vue 的做法，用 /resource/oss/listByIds 一次性换回 url。
 * 已有 url（手动上传当场的项）不重复请求。
 */
async function hydratePreviewUrls() {
  // 限定 status==='done'：排除上传中的项——其 uid 是 antd 临时 id（rc-upload-xxx）、无 url，
  // 否则会把临时 id 拼进 /listByIds，后端收到不存在的 id，最坏整批 400
  const pending = Object.values(fileListMap)
    .flat()
    .filter((f) => f.uid && !f.url && f.status === 'done');
  if (pending.length === 0) {
    return;
  }
  const ossFiles = await ossInfo(pending.map((f) => f.uid));
  const urlByOssId = new Map(ossFiles.map((o) => [o.ossId, o.url]));
  pending.forEach((f) => {
    const url = urlByOssId.get(f.uid as string);
    if (url) {
      f.url = url;
    }
  });
}

// 同时监听字典清单与草稿文件：草稿在组件挂载后才异步回填（index.vue 走 PUT/GET 草稿），
// 故不能只 watch 字典——否则回填晚到时这里已把各类型置空且不再更新，导致文件回显不出来。
// 回填以「列表当前为空且草稿有 ossId」为条件：只补空缺，不覆盖用户已上传 / 正在编辑的列表。
watch(
  [fileRequirements, () => kyb.draft.files],
  ([reqs]) => {
    let filled = false;
    reqs.forEach((req) => {
      const meta = kyb.draft.files?.[req.id];
      const current = fileListMap[req.id];
      // 未初始化：按草稿回填（有 ossId 显示回显项，否则空列表占位）
      if (!current) {
        fileListMap[req.id] = meta?.ossId ? [toDoneFile(req.id, meta)] : [];
        if (meta?.ossId) filled = true;
        return;
      }
      // 已初始化但仍为空、且草稿此刻有文件：补上晚到的回填
      if (current.length === 0 && meta?.ossId) {
        fileListMap[req.id] = [toDoneFile(req.id, meta)];
        filled = true;
        return;
      }
      // 草稿换了新 ossId（重新填充 / 重传），但列表仍是旧回显项：按新 ossId 重建，
      // 否则预览打开旧文件而提交的是新 ossId。限 every(done)：排除上传中的临时项避免误替换。
      if (
        meta?.ossId &&
        current.length > 0 &&
        current.every((f) => f.status === 'done') &&
        current[0]?.uid !== meta.ossId
      ) {
        fileListMap[req.id] = [toDoneFile(req.id, meta)];
        filled = true;
        return;
      }
      // 草稿此刻已无此文件、但列表仍残留 done 回显项：清空，跟上外部对 draft.files 的清空
      // （如切开户类型置 files={}、草稿回填空）。限 every(done)：排除上传中的项，避免误清；
      // 手动上传成功后 draft 必有对应 meta，故不会命中此分支。
      if (
        current.length > 0 &&
        !meta?.ossId &&
        current.every((f) => f.status === 'done')
      ) {
        fileListMap[req.id] = [];
      }
    });
    // 有新回填的回显项才去换 url（hydrate 内部按「缺 url」再过滤，避免重复请求）；
    // fire-and-forget，ossInfo 失败仅记录、不抛未捕获 rejection（预览破图不阻断表单）
    if (filled) {
      hydratePreviewUrls().catch((error) => {
        console.error('KYB 文件回显：换取预览 url 失败', error);
      });
    }
  },
  { immediate: true, deep: true },
);

/** 字节数格式化为可读文本，如 "2.4 MB" */
function formatFileSize(bytes?: number): string | undefined {
  if (!bytes || bytes <= 0) {
    return undefined;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// 上传成功：CompanyUpload 已把列表项 uid 置为 ossId，取出写入草稿
function onSuccess(reqId: string) {
  const file = fileListMap[reqId]?.[0];
  if (file?.uid) {
    kyb.setFile(reqId, {
      name: file.name ?? reqId,
      ossId: file.uid as string,
      sizeText: formatFileSize(file.size),
    });
  }
}
function onRemove(reqId: string) {
  kyb.setFile(reqId, undefined);
}

// 校验：必传文件是否齐全（选填文件不参与校验）
function validate() {
  return fileRequirements.value
    .filter((req) => req.required)
    .every((req) => files.value[req.id]?.ossId);
}
defineExpose({ validate });
</script>

<template>
  <div class="grid grid-cols-2 gap-4">
    <div
      v-for="req in fileRequirements"
      :key="req.id"
      class="border-border rounded-lg border p-4"
    >
      <div class="mb-3 flex items-center gap-2">
        <span class="text-foreground text-sm font-medium">
          {{ req.title }}
        </span>
        <Tag v-if="req.required" color="warning">
          {{ $t('kyb.files.required') }}
        </Tag>
      </div>
      <CompanyUpload
        v-if="fileListMap[req.id]"
        v-model:value="fileListMap[req.id]!"
        :max-count="1"
        :max-size="15"
        @success="onSuccess(req.id)"
        @remove="() => onRemove(req.id)"
      />
    </div>
    <p class="text-muted-foreground col-span-2 text-xs">
      {{ $t('kyb.files.formatTip') }}
    </p>
  </div>
</template>
