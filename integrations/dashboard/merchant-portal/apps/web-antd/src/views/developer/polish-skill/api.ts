import type {
  MerchantSkillCreateMeta,
  MerchantSkillDetail,
  MerchantSkillListItem,
  MerchantSkillListQuery,
  MerchantSkillSummary,
  MerchantSkillUpdateBody,
  PolishSkillTaskFailure,
} from './type';

import { ContentTypeEnum } from '#/api/helper';
import { requestClient } from '#/api/request';

/** Skill Marketplace 商户后台服务基础路径 */
const MARKETPLACE_BASE = '/skill-marketplace/merchant/skills';

/**
 * 查询商户 Skill 列表
 * 响应 data 为纯数组(无分页), 过滤在后端, 分页在前端本地处理
 * @param params 查询参数(status / keyword)
 */
export function merchantSkillList(params?: MerchantSkillListQuery) {
  return requestClient.get<MerchantSkillListItem[]>(MARKETPLACE_BASE, {
    params,
  });
}

/**
 * 查询 Skill 顶部概览统计(已发布数量 / 用户数)
 */
export function merchantSkillSummary() {
  return requestClient.get<MerchantSkillSummary>(`${MARKETPLACE_BASE}/summary`);
}

/**
 * 上传并创建 Skill (multipart: file + metadata json part)
 * @param file Skill ZIP 包
 * @param metadata Skill 元信息(作为 json part 传递)
 */
export function merchantSkillCreate(
  file: Blob | File,
  metadata?: MerchantSkillCreateMeta,
) {
  const formData = new FormData();
  formData.append('file', file);
  if (metadata) {
    formData.append(
      'metadata',
      new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
    );
  }
  return requestClient.post<MerchantSkillListItem>(MARKETPLACE_BASE, formData, {
    headers: { 'Content-Type': ContentTypeEnum.FORM_DATA },
    timeout: 30 * 1000,
  });
}

/**
 * 查询商户 Skill 详情
 * @param skillId Skill ID
 */
export function merchantSkillDetail(skillId: string) {
  return requestClient.get<MerchantSkillDetail>(
    `${MARKETPLACE_BASE}/${skillId}`,
  );
}

/**
 * 修改 Skill
 * - 不传 file: application/json, 仅更新元信息, 不创建新版本
 * - 传 file: multipart, 新建版本并重新上传 ZIP 触发润色
 * @param skillId Skill ID
 * @param metadata 可编辑元信息
 * @param file 可选, 修复后的 Skill ZIP 包
 */
export function merchantSkillUpdate(
  skillId: string,
  metadata: MerchantSkillUpdateBody,
  file?: Blob | File,
) {
  const url = `${MARKETPLACE_BASE}/${skillId}`;
  // 无文件: 走 JSON, 仅更新元信息
  if (!file) {
    return requestClient.put<MerchantSkillDetail>(url, metadata);
  }
  // 有文件: 走 multipart, 新建版本重新润色
  const formData = new FormData();
  formData.append('file', file);
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
  );
  return requestClient.put<MerchantSkillDetail>(url, formData, {
    headers: { 'Content-Type': ContentTypeEnum.FORM_DATA },
    timeout: 30 * 1000,
  });
}

/**
 * 发布 Skill 版本到官网(仅 reviewStatus = READY 的版本可发布)
 * @param skillId Skill ID
 * @param versionId 待发布版本 ID
 */
export function merchantSkillPublish(skillId: string, versionId: string) {
  return requestClient.post<MerchantSkillDetail>(
    `${MARKETPLACE_BASE}/${skillId}/publish`,
    { versionId },
  );
}

/**
 * 下架 Skill 官网展示(仅移除 public 可见性, 不清空当前公开版本)
 * @param skillId Skill ID
 */
export function merchantSkillUnpublish(skillId: string) {
  return requestClient.post<MerchantSkillDetail>(
    `${MARKETPLACE_BASE}/${skillId}/unpublish`,
  );
}

/**
 * 查询失败 Skill 的失败原因(仅 reviewStatus = FAILED 的 Skill 可查)
 * @param skillId Skill ID
 */
export function merchantSkillFailure(skillId: string) {
  return requestClient.get<PolishSkillTaskFailure>(
    `/skill-marketplace/merchant/skills/${skillId}/failure`,
  );
}

/**
 * 下载 Skill 输出包(仅 reviewStatus = READY 的版本可下载), 返回 application/zip 二进制流
 * @param skillId Skill ID
 * @param versionId 指定下载版本; 不传时后端按商户详情当前展示版本处理
 */
export function merchantSkillDownload(skillId: string, versionId?: string) {
  return requestClient.get<Blob>(
    `/skill-marketplace/merchant/skills/${skillId}/download`,
    {
      params: versionId ? { versionId } : undefined,
      responseType: 'blob',
      isTransformResponse: false,
      timeout: 30 * 1000,
    },
  );
}
