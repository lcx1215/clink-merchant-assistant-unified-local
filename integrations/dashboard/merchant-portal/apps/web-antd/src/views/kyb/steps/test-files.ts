import type { KybFileMeta } from '#/api/portal/kyb/model';

import { DictEnum } from '@vben/constants';

import { uploadApi } from '#/api';
import { isRequiredFileType } from '#/api/portal/kyb';
import { getDictOptions } from '#/utils/dict';

/**
 * 生成最小合法单空白页 PDF，供 UAT「测试数据填充」占位上传（走真实 uploadApi 拿 ossId）。
 *
 * xref 每条记录须恰好 20 字节（PDF 规范 7.5.4），故末尾空格写在引号内（' n \n'），
 * 防止格式化/去行尾空格把它清掉。
 */
function buildBlankPdf(): string {
  const header = '%PDF-1.4\n';
  const bodies = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >> >>',
  ];

  const offsets: number[] = [];
  let body = '';
  bodies.forEach((content, index) => {
    offsets.push(header.length + body.length);
    body += `${index + 1} 0 obj\n${content}\nendobj\n`;
  });

  const xrefStart = header.length + body.length;
  const size = bodies.length + 1;
  // 第 0 条为固定 free 记录，其余为各对象偏移
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    xref += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });

  const trailer = `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return header + body + xref + trailer;
}

const BLANK_PDF = buildBlankPdf();

// 每次新建 File，避免复用同一引用
function createBlankPdf(fileName: string): File {
  return new File([BLANK_PDF], fileName, { type: 'application/pdf' });
}

/**
 * 企业开户「测试数据填充」：为每个必填文件类型上传一份空白 PDF，返回 id → 元信息映射。
 * 必填判定同 enterprise-upload（company_files_type + isRequiredFileType）。
 * 任一上传失败即抛出，不写入部分结果。
 */
export async function uploadTestRequiredFiles(): Promise<
  Record<string, KybFileMeta>
> {
  const requiredIds = getDictOptions(DictEnum.company_files_type)
    .map((item) => String(item.value))
    .filter((id) => isRequiredFileType(id));

  // 字典未加载时 getDictOptions 返空数组，Promise.all([]) 会静默返回 {}，
  // 让调用方误判「上传成功」却零文件、第四步校验反而失败。空清单一律抛出。
  if (requiredIds.length === 0) {
    throw new Error('必填文件类型字典未就绪，无法生成测试文件');
  }

  const results = await Promise.all(
    requiredIds.map(async (id) => {
      const fileName = `test-${id}.pdf`;
      const resp = await uploadApi(createBlankPdf(fileName), {
        otherData: { UploadType: 'tenant_file_pdf' },
      });
      // 缺 ossId 的 meta 会让第四步 validate() 校验不到文件，故视为失败抛出
      if (!resp.ossId) {
        throw new Error(`测试文件 ${fileName} 上传未返回 ossId`);
      }
      const meta: KybFileMeta = {
        name: resp.fileName || fileName,
        ossId: resp.ossId,
        sizeText: '1 KB',
      };
      return [id, meta] as const;
    }),
  );

  return Object.fromEntries(results);
}
