import { DictEnum } from '@vben/constants';

import { getDictOptions } from '#/utils/dict';

/**
 * Sumsub 证件类型 → 可读文案，取后端字典 sumsub_id_doc_type（中英随站点语言）。
 * 开户向导内复用：身份验证步（sumsub-verify）与确认页（confirm-submit）的「Sumsub 回传身份信息」。
 * 字典尚未加载完成时返回 undefined（由调用方占位），避免「先显原始 code 再变标签」的闪烁；
 * 已加载但未命中才回退到原始 code。
 */
export function sumsubIdDocTypeLabel(type?: string): string | undefined {
  if (!type) {
    return undefined;
  }
  const options = getDictOptions(DictEnum.sumsub_id_doc_type);
  if (options.length === 0) {
    return undefined;
  }
  return options.find((item) => item.value === type)?.label ?? type;
}
